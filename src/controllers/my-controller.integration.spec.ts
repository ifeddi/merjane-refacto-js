import {
	describe, it, expect, beforeEach,
	afterEach, vi,
} from 'vitest';
import {type FastifyInstance} from 'fastify';
import supertest from 'supertest';
import {eq} from 'drizzle-orm';
import {type DeepMockProxy, mockDeep} from 'vitest-mock-extended';
import {asValue} from 'awilix';
import {type INotificationService} from '@/services/notifications.port.js';
import {
	type Product,
	type ProductInsert,
	products,
	orders,
	ordersToProducts,
} from '@/db/schema.js';
import {type Database} from '@/db/type.js';
import {buildFastify} from '@/fastify.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-06-15T12:00:00.000Z');
const daysFromNow = (days: number) => new Date(NOW.getTime() + (days * DAY_IN_MS));

describe('MyController Integration Tests', () => {
	let fastify: FastifyInstance;
	let database: Database;
	let notificationServiceMock: DeepMockProxy<INotificationService>;

	beforeEach(async () => {
		vi.useFakeTimers({toFake: ['Date']});
		vi.setSystemTime(NOW);
		notificationServiceMock = mockDeep<INotificationService>();

		fastify = await buildFastify();
		fastify.diContainer.register({
			notificationService: asValue(notificationServiceMock as INotificationService),
		});
		await fastify.ready();
		database = fastify.database;
	});
	afterEach(async () => {
		await fastify.close();
		vi.useRealTimers();
	});

	it('ProcessOrderShouldReturn', async () => {
		const client = supertest(fastify.server);
		const {orderId} = createOrder(createProducts());

		await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

		const resultOrder = await database.query.orders.findFirst({where: eq(orders.id, orderId)});
		expect(resultOrder!.id).toBe(orderId);
	});

	it('returns the processed order id', async () => {
		const {orderId} = createOrder([normal({available: 1})]);

		const response = await processOrder(orderId);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({orderId});
	});

	it('processes an order without products', async () => {
		const {orderId} = createOrder([]);

		const response = await processOrder(orderId);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({orderId});
		expectNoNotification();
	});

	it('responds 404 when the order does not exist', async () => {
		const response = await processOrder(999);

		expect(response.status).toBe(404);
		expect(response.body).toEqual({message: 'Order 999 not found'});
	});

	it('processes every product of the order', async () => {
		const {orderId, productIds} = createOrder([
			normal({available: 3}),
			expirable({available: 5, expiryDate: daysFromNow(10)}),
		]);

		await processOrder(orderId);

		expect(await findAvailable(productIds[0]!)).toBe(2);
		expect(await findAvailable(productIds[1]!)).toBe(4);
	});

	describe('NORMAL product', () => {
		it('decrements stock when available', async () => {
			const {orderId, productIds: [id]} = createOrder([normal({available: 30, leadTime: 15})]);

			await processOrder(orderId);

			expect(await findProduct(id!)).toMatchObject({available: 29, leadTime: 15});
			expectNoNotification();
		});

		it('notifies a delay when out of stock with a lead time', async () => {
			const {orderId, productIds: [id]} = createOrder([normal({available: 0, leadTime: 10, name: 'USB Dongle'})]);

			await processOrder(orderId);

			expect(await findProduct(id!)).toMatchObject({available: 0, leadTime: 10});
			expectCalledOnceWith(notificationServiceMock.sendDelayNotification, 10, 'USB Dongle');
			expect(notificationServiceMock.sendOutOfStockNotification).not.toHaveBeenCalled();
			expect(notificationServiceMock.sendExpirationNotification).not.toHaveBeenCalled();
		});

		it('does nothing when out of stock without lead time', async () => {
			const {orderId, productIds: [id]} = createOrder([normal({available: 0, leadTime: 0})]);

			await processOrder(orderId);

			expect(await findProduct(id!)).toMatchObject({available: 0, leadTime: 0});
			expectNoNotification();
		});
	});

	describe('SEASONAL product', () => {
		const inSeason = {seasonStartDate: daysFromNow(-2), seasonEndDate: daysFromNow(58)};

		it('decrements stock when in season and available', async () => {
			const {orderId, productIds: [id]} = createOrder([seasonal({...inSeason, available: 30})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(29);
			expectNoNotification();
		});

		it('notifies a delay when out of stock in season and restock happens before season end', async () => {
			const {orderId, productIds: [id]} = createOrder([seasonal({
				...inSeason, available: 0, leadTime: 15, name: 'Watermelon',
			})]);

			await processOrder(orderId);

			expect(await findProduct(id!)).toMatchObject({available: 0, leadTime: 15});
			expectCalledOnceWith(notificationServiceMock.sendDelayNotification, 15, 'Watermelon');
			expect(notificationServiceMock.sendOutOfStockNotification).not.toHaveBeenCalled();
		});

		it('notifies out of stock and empties stock when restock happens after season end', async () => {
			const {orderId, productIds: [id]} = createOrder([seasonal({
				...inSeason, available: 0, leadTime: 90, name: 'Watermelon',
			})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(0);
			expectCalledOnceWith(notificationServiceMock.sendOutOfStockNotification, 'Watermelon');
			expect(notificationServiceMock.sendDelayNotification).not.toHaveBeenCalled();
		});

		it('notifies out of stock and keeps stock when season has not started', async () => {
			const {orderId, productIds: [id]} = createOrder([seasonal({
				available: 30, leadTime: 15, name: 'Grapes', seasonStartDate: daysFromNow(180), seasonEndDate: daysFromNow(240),
			})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(30);
			expectCalledOnceWith(notificationServiceMock.sendOutOfStockNotification, 'Grapes');
			expect(notificationServiceMock.sendDelayNotification).not.toHaveBeenCalled();
		});

		it('notifies out of stock and empties stock when season is over', async () => {
			const {orderId, productIds: [id]} = createOrder([seasonal({
				available: 30, leadTime: 15, name: 'Strawberry', seasonStartDate: daysFromNow(-60), seasonEndDate: daysFromNow(-2),
			})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(0);
			expectCalledOnceWith(notificationServiceMock.sendOutOfStockNotification, 'Strawberry');
		});

		// Current behavior: season bounds are exclusive, so ordering exactly at season start does not sell
		it('notifies a delay without selling when ordered exactly at season start', async () => {
			const {orderId, productIds: [id]} = createOrder([seasonal({
				available: 30, leadTime: 15, name: 'Melon', seasonStartDate: NOW, seasonEndDate: daysFromNow(60),
			})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(30);
			expectCalledOnceWith(notificationServiceMock.sendDelayNotification, 15, 'Melon');
		});
	});

	describe('EXPIRABLE product', () => {
		it('decrements stock when not expired and available', async () => {
			const {orderId, productIds: [id]} = createOrder([expirable({available: 30, expiryDate: daysFromNow(26)})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(29);
			expectNoNotification();
		});

		it('notifies expiration and empties stock when expired', async () => {
			const expiryDate = daysFromNow(-2);
			const {orderId, productIds: [id]} = createOrder([expirable({available: 6, name: 'Milk', expiryDate})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(0);
			expectCalledOnceWith(notificationServiceMock.sendExpirationNotification, 'Milk', expiryDate);
		});

		it('considers a product expiring right now as expired', async () => {
			const {orderId, productIds: [id]} = createOrder([expirable({available: 6, name: 'Yogurt', expiryDate: NOW})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(0);
			expectCalledOnceWith(notificationServiceMock.sendExpirationNotification, 'Yogurt', NOW);
		});

		// Current behavior: an out of stock product triggers an expiration notification even if not expired
		it('notifies expiration when out of stock even if not expired', async () => {
			const expiryDate = daysFromNow(26);
			const {orderId, productIds: [id]} = createOrder([expirable({available: 0, name: 'Butter', expiryDate})]);

			await processOrder(orderId);

			expect(await findAvailable(id!)).toBe(0);
			expectCalledOnceWith(notificationServiceMock.sendExpirationNotification, 'Butter', expiryDate);
			expect(notificationServiceMock.sendDelayNotification).not.toHaveBeenCalled();
		});
	});

	it('ignores products with an unknown type', async () => {
		const {orderId, productIds: [id]} = createOrder([{
			leadTime: 5, available: 3, type: 'UNKNOWN', name: 'Mystery',
		}]);

		await processOrder(orderId);

		expect(await findAvailable(id!)).toBe(3);
		expectNoNotification();
	});

	async function processOrder(orderId: number) {
		return supertest(fastify.server).post(`/orders/${orderId}/processOrder`);
	}

	function createOrder(productsToInsert: ProductInsert[]): {orderId: number; productIds: number[]} {
		return database.transaction(tx => {
			const order = tx.insert(orders).values([{}]).returning({orderId: orders.id}).get();
			if (productsToInsert.length === 0) {
				return {orderId: order.orderId, productIds: []};
			}

			const productList = tx.insert(products).values(productsToInsert).returning({productId: products.id}).all();
			tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order.orderId, productId: p.productId}))).run();
			return {orderId: order.orderId, productIds: productList.map(p => p.productId)};
		});
	}

	async function findProduct(id: number): Promise<Product> {
		return (await database.query.products.findFirst({where: eq(products.id, id)}))!;
	}

	async function findAvailable(id: number): Promise<number> {
		const product = await findProduct(id);
		return product.available;
	}

	function expectCalledOnceWith<CallParameters extends unknown[]>(mockFunction: (...parameters: CallParameters) => void, ...expectedParameters: CallParameters) {
		expect(mockFunction).toHaveBeenCalledOnce();
		expect(mockFunction).toHaveBeenCalledWith(...expectedParameters);
	}

	function expectNoNotification() {
		expect(notificationServiceMock.sendDelayNotification).not.toHaveBeenCalled();
		expect(notificationServiceMock.sendOutOfStockNotification).not.toHaveBeenCalled();
		expect(notificationServiceMock.sendExpirationNotification).not.toHaveBeenCalled();
	}

	function normal(overrides: Partial<ProductInsert> = {}): ProductInsert {
		return {
			leadTime: 15, available: 30, type: 'NORMAL', name: 'USB Cable', ...overrides,
		};
	}

	function seasonal(overrides: Partial<ProductInsert> = {}): ProductInsert {
		return {
			leadTime: 15, available: 30, type: 'SEASONAL', name: 'Watermelon', ...overrides,
		};
	}

	function expirable(overrides: Partial<ProductInsert> = {}): ProductInsert {
		return {
			leadTime: 15, available: 30, type: 'EXPIRABLE', name: 'Butter', ...overrides,
		};
	}

	function createProducts(): ProductInsert[] {
		return [
			normal({leadTime: 15, available: 30, name: 'USB Cable'}),
			normal({leadTime: 10, available: 0, name: 'USB Dongle'}),
			expirable({
				leadTime: 15, available: 30, name: 'Butter', expiryDate: daysFromNow(26),
			}),
			expirable({
				leadTime: 90, available: 6, name: 'Milk', expiryDate: daysFromNow(-2),
			}),
			seasonal({
				leadTime: 15, available: 30, name: 'Watermelon', seasonStartDate: daysFromNow(-2), seasonEndDate: daysFromNow(58),
			}),
			seasonal({
				leadTime: 15, available: 30, name: 'Grapes', seasonStartDate: daysFromNow(180), seasonEndDate: daysFromNow(240),
			}),
		];
	}
});
