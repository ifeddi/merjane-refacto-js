import {
	describe, it, expect, beforeEach,
	afterEach,
} from 'vitest';
import {mockDeep, type DeepMockProxy} from 'vitest-mock-extended';
import {eq} from 'drizzle-orm';
import {type INotificationService} from '../notifications.port.js';
import {type IClock} from '../clock.port.js';
import {createDatabaseMock, cleanUp} from '../../utils/test-utils/database-tools.ts.js';
import {ProductService} from './product.service.js';
import {toDomainProduct} from '@/db/mappers/product.mapper.js';
import {DrizzleProductRepository} from '@/db/repositories/drizzle-product.repository.js';
import {products, type Product} from '@/db/schema.js';
import {type Database} from '@/db/type.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-06-15T12:00:00.000Z');
const daysFromNow = (days: number) => new Date(NOW.getTime() + (days * DAY_IN_MS));

describe('ProductService Tests', () => {
	let notificationServiceMock: DeepMockProxy<INotificationService>;
	let productService: ProductService;
	let databaseMock: Database;
	let databaseName: string;
	let closeDatabase: () => void;

	beforeEach(async () => {
		({databaseMock, databaseName, close: closeDatabase} = await createDatabaseMock());
		notificationServiceMock = mockDeep<INotificationService>();
		const fixedClock: IClock = {now: () => NOW};
		productService = new ProductService({
			notificationService: notificationServiceMock,
			productRepository: new DrizzleProductRepository({db: databaseMock}),
			clock: fixedClock,
		});
	});

	afterEach(async () => {
		closeDatabase();
		await cleanUp(databaseName);
	});

	it('persists the sold product without notifying', async () => {
		// GIVEN
		const product = await insertProduct({type: 'NORMAL', available: 10});

		// WHEN
		await productService.processOrderedProduct(toDomainProduct(product));

		// THEN
		expect(await findProduct(product.id)).toEqual({...product, available: 9});
		expect(notificationServiceMock.sendDelayNotification).not.toHaveBeenCalled();
		expect(notificationServiceMock.sendOutOfStockNotification).not.toHaveBeenCalled();
		expect(notificationServiceMock.sendExpirationNotification).not.toHaveBeenCalled();
	});

	it('sends a delay notification', async () => {
		// GIVEN
		const product = await insertProduct({
			type: 'NORMAL', available: 0, leadTime: 15, name: 'RJ45 Cable',
		});

		// WHEN
		await productService.processOrderedProduct(toDomainProduct(product));

		// THEN
		expect(notificationServiceMock.sendDelayNotification).toHaveBeenCalledWith(15, 'RJ45 Cable');
		expect(await findProduct(product.id)).toEqual(product);
	});

	it('sends an out of stock notification and persists the emptied stock', async () => {
		// GIVEN
		const product = await insertProduct({
			type: 'SEASONAL', available: 5, name: 'Strawberry', seasonStartDate: daysFromNow(-60), seasonEndDate: daysFromNow(-2),
		});

		// WHEN
		await productService.processOrderedProduct(toDomainProduct(product));

		// THEN
		expect(notificationServiceMock.sendOutOfStockNotification).toHaveBeenCalledWith('Strawberry');
		expect(await findProduct(product.id)).toEqual({...product, available: 0});
	});

	it('sends an expiration notification and persists the emptied stock', async () => {
		// GIVEN
		const expiryDate = daysFromNow(-1);
		const product = await insertProduct({
			type: 'EXPIRABLE', available: 5, name: 'Milk', expiryDate,
		});

		// WHEN
		await productService.processOrderedProduct(toDomainProduct(product));

		// THEN
		expect(notificationServiceMock.sendExpirationNotification).toHaveBeenCalledWith('Milk', expiryDate);
		expect(await findProduct(product.id)).toEqual({...product, available: 0});
	});

	async function insertProduct(overrides: Partial<Product>): Promise<Product> {
		const product: Product = {
			id: 1,
			leadTime: 15,
			available: 10,
			type: 'NORMAL',
			name: 'Product',
			expiryDate: null,
			seasonStartDate: null,
			seasonEndDate: null,
			...overrides,
		};
		await databaseMock.insert(products).values(product);
		return product;
	}

	async function findProduct(id: number) {
		return databaseMock.query.products.findFirst({where: eq(products.id, id)});
	}
});
