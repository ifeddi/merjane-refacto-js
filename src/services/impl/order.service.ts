import {type Cradle} from '@fastify/awilix';
import {type IOrderRepository} from '../order.repository.port.js';
import {type ProductService} from './product.service.js';

export class OrderNotFoundError extends Error {
	public constructor(public readonly orderId: number) {
		super(`Order ${orderId} not found`);
		this.name = 'OrderNotFoundError';
	}
}

export class OrderService {
	private readonly orderRepository: IOrderRepository;
	private readonly productService: ProductService;

	public constructor({orderRepository, productService}: Pick<Cradle, 'orderRepository' | 'productService'>) {
		this.orderRepository = orderRepository;
		this.productService = productService;
	}

	public async processOrder(orderId: number): Promise<void> {
		const orderedProducts = await this.orderRepository.findProductsOfOrder(orderId);
		if (!orderedProducts) {
			throw new OrderNotFoundError(orderId);
		}

		for (const product of orderedProducts) {
			// Products are processed one after the other, as in the legacy implementation
			await this.productService.processOrderedProduct(product); // eslint-disable-line no-await-in-loop
		}
	}
}
