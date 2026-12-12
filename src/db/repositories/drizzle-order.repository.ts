import {type Cradle} from '@fastify/awilix';
import {eq} from 'drizzle-orm';
import {orders} from '../schema.js';
import {type Database} from '../type.js';
import {toDomainProduct} from '../mappers/product.mapper.js';
import {type IOrderRepository} from '@/services/order.repository.port.js';
import {type Product} from '@/domain/product.js';

export class DrizzleOrderRepository implements IOrderRepository {
	private readonly db: Database;

	public constructor({db}: Pick<Cradle, 'db'>) {
		this.db = db;
	}

	public async findProductsOfOrder(orderId: number): Promise<Product[] | undefined> {
		const order = await this.db.query.orders.findFirst({
			where: eq(orders.id, orderId),
			with: {
				products: {
					columns: {},
					with: {product: true},
				},
			},
		});

		return order?.products.map(({product}) => toDomainProduct(product));
	}
}
