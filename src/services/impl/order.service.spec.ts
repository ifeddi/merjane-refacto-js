import {
	describe, it, expect, beforeEach,
} from 'vitest';
import {mockDeep, type DeepMockProxy} from 'vitest-mock-extended';
import {type IOrderRepository} from '../order.repository.port.js';
import {OrderNotFoundError, OrderService} from './order.service.js';
import {type ProductService} from './product.service.js';
import {type Product} from '@/domain/product.js';

function aProduct(id: number): Product {
	return {
		id,
		name: `Product ${id}`,
		type: 'NORMAL',
		available: 10,
		leadTime: 15,
		expiryDate: undefined,
		seasonStartDate: undefined,
		seasonEndDate: undefined,
	};
}

describe('OrderService', () => {
	let orderRepositoryMock: DeepMockProxy<IOrderRepository>;
	let productServiceMock: DeepMockProxy<ProductService>;
	let orderService: OrderService;

	beforeEach(() => {
		orderRepositoryMock = mockDeep<IOrderRepository>();
		productServiceMock = mockDeep<ProductService>();
		orderService = new OrderService({orderRepository: orderRepositoryMock, productService: productServiceMock});
	});

	it('processes every product of the order', async () => {
		// GIVEN
		const products = [aProduct(1), aProduct(2)];
		orderRepositoryMock.findProductsOfOrder.calledWith(42).mockResolvedValue(products);

		// WHEN
		await orderService.processOrder(42);

		// THEN
		expect(productServiceMock.processOrderedProduct).toHaveBeenCalledTimes(2);
		expect(productServiceMock.processOrderedProduct).toHaveBeenNthCalledWith(1, products[0]);
		expect(productServiceMock.processOrderedProduct).toHaveBeenNthCalledWith(2, products[1]);
	});

	it('does nothing for an order without products', async () => {
		// GIVEN
		orderRepositoryMock.findProductsOfOrder.calledWith(42).mockResolvedValue([]);

		// WHEN
		await orderService.processOrder(42);

		// THEN
		expect(productServiceMock.processOrderedProduct).not.toHaveBeenCalled();
	});

	it('throws OrderNotFoundError when the order does not exist', async () => {
		// GIVEN
		orderRepositoryMock.findProductsOfOrder.calledWith(404).mockResolvedValue(undefined);

		// WHEN / THEN
		await expect(orderService.processOrder(404)).rejects.toThrow(OrderNotFoundError);
		expect(productServiceMock.processOrderedProduct).not.toHaveBeenCalled();
	});
});
