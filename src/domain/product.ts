export const PRODUCT_TYPES = ['NORMAL', 'SEASONAL', 'EXPIRABLE'] as const;

export type ProductType = typeof PRODUCT_TYPES[number];

export type Product = {
	id: number;
	name: string;
	type: string;
	available: number;
	leadTime: number;
	expiryDate: Date | undefined;
	seasonStartDate: Date | undefined;
	seasonEndDate: Date | undefined;
};

export function isKnownProductType(type: string): type is ProductType {
	return (PRODUCT_TYPES as readonly string[]).includes(type);
}
