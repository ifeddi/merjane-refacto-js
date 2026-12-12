import {type Cradle} from '@fastify/awilix';
import {eq} from 'drizzle-orm';
import {type INotificationService} from '../notifications.port.js';
import {type IClock} from '../clock.port.js';
import {products} from '@/db/schema.js';
import {type Database} from '@/db/type.js';
import {toProductRow} from '@/db/mappers/product.mapper.js';
import {type Product} from '@/domain/product.js';
import {orderProduct, type ProductNotification} from '@/domain/product-ordering.js';

export class ProductService {
	private readonly ns: INotificationService;
	private readonly db: Database;
	private readonly clock: IClock;

	public constructor({ns, db, clock}: Pick<Cradle, 'ns' | 'db' | 'clock'>) {
		this.ns = ns;
		this.db = db;
		this.clock = clock;
	}

	public async processOrderedProduct(product: Product): Promise<void> {
		const {product: updatedProduct, notification} = orderProduct(product, this.clock.now());

		await this.db.update(products).set(toProductRow(updatedProduct)).where(eq(products.id, updatedProduct.id));
		if (notification) {
			this.notify(notification);
		}
	}

	private notify(notification: ProductNotification): void {
		switch (notification.type) {
			case 'DELAY': {
				this.ns.sendDelayNotification(notification.leadTime, notification.productName);
				break;
			}

			case 'OUT_OF_STOCK': {
				this.ns.sendOutOfStockNotification(notification.productName);
				break;
			}

			case 'EXPIRATION': {
				this.ns.sendExpirationNotification(notification.productName, notification.expiryDate);
				break;
			}
		}
	}
}
