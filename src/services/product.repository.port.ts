import {type Product} from '@/domain/product.js';

export type IProductRepository = {
	save(product: Product): Promise<void>;
};
