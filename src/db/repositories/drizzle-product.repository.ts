import {type Cradle} from '@fastify/awilix';
import {eq} from 'drizzle-orm';
import {products} from '../schema.js';
import {type Database} from '../type.js';
import {toProductRow} from '../mappers/product.mapper.js';
import {type IProductRepository} from '@/services/product.repository.port.js';
import {type Product} from '@/domain/product.js';

export class DrizzleProductRepository implements IProductRepository {
	private readonly db: Database;

	public constructor({db}: Pick<Cradle, 'db'>) {
		this.db = db;
	}

	public async save(product: Product): Promise<void> {
		await this.db.update(products).set(toProductRow(product)).where(eq(products.id, product.id));
	}
}
