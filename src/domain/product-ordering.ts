import {type Product, type ProductType, isKnownProductType} from './product.js';

export type ProductNotification =
	| {type: 'DELAY'; productName: string; leadTime: number}
	| {type: 'OUT_OF_STOCK'; productName: string}
	| {type: 'EXPIRATION'; productName: string; expiryDate: Date};

export type OrderingOutcome = {
	product: Product;
	notification?: ProductNotification;
};

type OrderingRule = (product: Product, now: Date) => OrderingOutcome;

const DAY_IN_MS = 24 * 60 * 60 * 1000;

/**
 * Computes what happens to a product when it is ordered: the updated product
 * and the notification to send to customers, if any. Pure function, no side effect.
 */
export function orderProduct(product: Product, now: Date): OrderingOutcome {
	if (!isKnownProductType(product.type)) {
		return unchanged(product);
	}

	return orderingRules[product.type](product, now);
}

const orderingRules: Record<ProductType, OrderingRule> = {
	NORMAL: orderNormalProduct,
	SEASONAL: orderSeasonalProduct,
	EXPIRABLE: orderExpirableProduct,
};

function orderNormalProduct(product: Product): OrderingOutcome {
	if (isInStock(product)) {
		return sell(product);
	}

	if (product.leadTime > 0) {
		return delay(product);
	}

	return unchanged(product);
}

function orderSeasonalProduct(product: Product, now: Date): OrderingOutcome {
	const {seasonStartDate, seasonEndDate} = product;
	if (!seasonStartDate || !seasonEndDate) {
		return outOfStock(product, {emptyStock: true});
	}

	const isInSeason = now > seasonStartDate && now < seasonEndDate;
	if (isInSeason && isInStock(product)) {
		return sell(product);
	}

	const restockDate = new Date(now.getTime() + (product.leadTime * DAY_IN_MS));
	if (restockDate > seasonEndDate) {
		return outOfStock(product, {emptyStock: true});
	}

	if (seasonStartDate > now) {
		return outOfStock(product, {emptyStock: false});
	}

	return delay(product);
}

function orderExpirableProduct(product: Product, now: Date): OrderingOutcome {
	const {expiryDate} = product;
	if (!expiryDate) {
		return {product: {...product, available: 0}};
	}

	if (isInStock(product) && expiryDate > now) {
		return sell(product);
	}

	return {
		product: {...product, available: 0},
		notification: {type: 'EXPIRATION', productName: product.name, expiryDate},
	};
}

function isInStock(product: Product): boolean {
	return product.available > 0;
}

function sell(product: Product): OrderingOutcome {
	return {product: {...product, available: product.available - 1}};
}

function delay(product: Product): OrderingOutcome {
	return {
		product,
		notification: {type: 'DELAY', productName: product.name, leadTime: product.leadTime},
	};
}

function outOfStock(product: Product, {emptyStock}: {emptyStock: boolean}): OrderingOutcome {
	return {
		product: emptyStock ? {...product, available: 0} : product,
		notification: {type: 'OUT_OF_STOCK', productName: product.name},
	};
}

function unchanged(product: Product): OrderingOutcome {
	return {product};
}
