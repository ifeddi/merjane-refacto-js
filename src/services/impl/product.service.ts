import {type Cradle} from '@fastify/awilix';
import {type INotificationService} from '../notifications.port.js';
import {type IClock} from '../clock.port.js';
import {type IProductRepository} from '../product.repository.port.js';
import {type Product} from '@/domain/product.js';
import {orderProduct, type ProductNotification} from '@/domain/product-ordering.js';

export class ProductService {
	private readonly ns: INotificationService;
	private readonly productRepository: IProductRepository;
	private readonly clock: IClock;

	public constructor({ns, productRepository, clock}: Pick<Cradle, 'ns' | 'productRepository' | 'clock'>) {
		this.ns = ns;
		this.productRepository = productRepository;
		this.clock = clock;
	}

	public async processOrderedProduct(product: Product): Promise<void> {
		const {product: updatedProduct, notification} = orderProduct(product, this.clock.now());

		await this.productRepository.save(updatedProduct);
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
