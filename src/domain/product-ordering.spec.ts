import {describe, it, expect} from 'vitest';
import {orderProduct} from './product-ordering.js';
import {type Product} from './product.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-06-15T12:00:00.000Z');
const daysFromNow = (days: number) => new Date(NOW.getTime() + (days * DAY_IN_MS));

function aProduct(overrides: Partial<Product>): Product {
	return {
		id: 1,
		name: 'Product',
		type: 'NORMAL',
		available: 10,
		leadTime: 15,
		expiryDate: undefined,
		seasonStartDate: undefined,
		seasonEndDate: undefined,
		...overrides,
	};
}

describe('orderProduct', () => {
	describe('NORMAL product', () => {
		it('sells one unit when in stock', () => {
			const product = aProduct({type: 'NORMAL', available: 10});

			const outcome = orderProduct(product, NOW);

			expect(outcome).toEqual({product: {...product, available: 9}});
		});

		it('announces a delay when out of stock with a lead time', () => {
			const product = aProduct({
				type: 'NORMAL', available: 0, leadTime: 10, name: 'USB Dongle',
			});

			const outcome = orderProduct(product, NOW);

			expect(outcome).toEqual({
				product,
				notification: {type: 'DELAY', productName: 'USB Dongle', leadTime: 10},
			});
		});

		it('does nothing when out of stock without lead time', () => {
			const product = aProduct({type: 'NORMAL', available: 0, leadTime: 0});

			expect(orderProduct(product, NOW)).toEqual({product});
		});
	});

	describe('SEASONAL product', () => {
		const inSeason = {type: 'SEASONAL', seasonStartDate: daysFromNow(-2), seasonEndDate: daysFromNow(58)};

		it('sells one unit when in season and in stock', () => {
			const product = aProduct({...inSeason, available: 10});

			expect(orderProduct(product, NOW)).toEqual({product: {...product, available: 9}});
		});

		it('announces a delay when out of stock and restock happens before season end', () => {
			const product = aProduct({
				...inSeason, available: 0, leadTime: 15, name: 'Watermelon',
			});

			expect(orderProduct(product, NOW)).toEqual({
				product,
				notification: {type: 'DELAY', productName: 'Watermelon', leadTime: 15},
			});
		});

		it('is unavailable and emptied when restock happens after season end', () => {
			const product = aProduct({
				...inSeason, available: 0, leadTime: 90, name: 'Watermelon',
			});

			expect(orderProduct(product, NOW)).toEqual({
				product: {...product, available: 0},
				notification: {type: 'OUT_OF_STOCK', productName: 'Watermelon'},
			});
		});

		it('is unavailable but keeps its stock when season has not started', () => {
			const product = aProduct({
				type: 'SEASONAL', available: 30, leadTime: 15, name: 'Grapes', seasonStartDate: daysFromNow(180), seasonEndDate: daysFromNow(240),
			});

			expect(orderProduct(product, NOW)).toEqual({
				product,
				notification: {type: 'OUT_OF_STOCK', productName: 'Grapes'},
			});
		});

		it('is unavailable and emptied when season is over', () => {
			const product = aProduct({
				type: 'SEASONAL', available: 30, leadTime: 15, name: 'Strawberry', seasonStartDate: daysFromNow(-60), seasonEndDate: daysFromNow(-2),
			});

			expect(orderProduct(product, NOW)).toEqual({
				product: {...product, available: 0},
				notification: {type: 'OUT_OF_STOCK', productName: 'Strawberry'},
			});
		});

		it('treats season bounds as exclusive: ordering exactly at season start announces a delay', () => {
			const product = aProduct({
				type: 'SEASONAL', available: 30, leadTime: 15, name: 'Melon', seasonStartDate: NOW, seasonEndDate: daysFromNow(60),
			});

			expect(orderProduct(product, NOW)).toEqual({
				product,
				notification: {type: 'DELAY', productName: 'Melon', leadTime: 15},
			});
		});

		it('is unavailable and emptied when season dates are missing', () => {
			const product = aProduct({type: 'SEASONAL', available: 30, name: 'Kiwi'});

			expect(orderProduct(product, NOW)).toEqual({
				product: {...product, available: 0},
				notification: {type: 'OUT_OF_STOCK', productName: 'Kiwi'},
			});
		});
	});

	describe('EXPIRABLE product', () => {
		it('sells one unit when not expired and in stock', () => {
			const product = aProduct({type: 'EXPIRABLE', available: 30, expiryDate: daysFromNow(26)});

			expect(orderProduct(product, NOW)).toEqual({product: {...product, available: 29}});
		});

		it('is emptied and notifies expiration when expired', () => {
			const expiryDate = daysFromNow(-2);
			const product = aProduct({
				type: 'EXPIRABLE', available: 6, name: 'Milk', expiryDate,
			});

			expect(orderProduct(product, NOW)).toEqual({
				product: {...product, available: 0},
				notification: {type: 'EXPIRATION', productName: 'Milk', expiryDate},
			});
		});

		it('considers a product expiring right now as expired', () => {
			const product = aProduct({
				type: 'EXPIRABLE', available: 6, name: 'Yogurt', expiryDate: NOW,
			});

			expect(orderProduct(product, NOW).notification).toEqual({type: 'EXPIRATION', productName: 'Yogurt', expiryDate: NOW});
		});

		it('notifies expiration when out of stock even if not expired (legacy behavior)', () => {
			const expiryDate = daysFromNow(26);
			const product = aProduct({
				type: 'EXPIRABLE', available: 0, name: 'Butter', expiryDate,
			});

			expect(orderProduct(product, NOW)).toEqual({
				product,
				notification: {type: 'EXPIRATION', productName: 'Butter', expiryDate},
			});
		});

		it('is emptied without notification when expiry date is missing', () => {
			const product = aProduct({type: 'EXPIRABLE', available: 6});

			expect(orderProduct(product, NOW)).toEqual({product: {...product, available: 0}});
		});
	});

	it('leaves products of unknown type unchanged', () => {
		const product = aProduct({type: 'UNKNOWN', available: 3});

		expect(orderProduct(product, NOW)).toEqual({product});
	});

	it('does not mutate the given product', () => {
		const product = aProduct({type: 'NORMAL', available: 10});

		orderProduct(product, NOW);

		expect(product.available).toBe(10);
	});
});
