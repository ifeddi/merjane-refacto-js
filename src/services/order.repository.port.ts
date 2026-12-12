import {type Product} from '@/domain/product.js';

export type IOrderRepository = {
	/**
	 * Returns the products of the order, or undefined when the order does not exist.
	 */
	findProductsOfOrder(orderId: number): Promise<Product[] | undefined>;
};
