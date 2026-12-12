import {type Product as ProductRow} from '../schema.js';
import {type Product} from '@/domain/product.js';

export function toDomainProduct(row: ProductRow): Product {
	return {
		id: row.id,
		name: row.name,
		type: row.type,
		available: row.available,
		leadTime: row.leadTime,
		expiryDate: row.expiryDate ?? undefined,
		seasonStartDate: row.seasonStartDate ?? undefined,
		seasonEndDate: row.seasonEndDate ?? undefined,
	};
}

export function toProductRow(product: Product): ProductRow {
	return {
		...product,
		expiryDate: product.expiryDate ?? null,
		seasonStartDate: product.seasonStartDate ?? null,
		seasonEndDate: product.seasonEndDate ?? null,
	};
}
