import { z } from 'zod';

// ============ ENUMS ============

export const UserRole = z.enum(['buyer', 'seller', 'both']);
export type UserRole = z.infer<typeof UserRole>;

export const StripeAccountStatus = z.enum(['pending', 'active', 'restricted', 'disabled']);
export type StripeAccountStatus = z.infer<typeof StripeAccountStatus>;

export const ProductStatus = z.enum(['draft', 'active', 'archived']);
export type ProductStatus = z.infer<typeof ProductStatus>;

export const OrderStatus = z.enum([
  'pending',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
]);
export type OrderStatus = z.infer<typeof OrderStatus>;

export const OrderItemStatus = z.enum(['pending', 'processing', 'shipped', 'delivered']);
export type OrderItemStatus = z.infer<typeof OrderItemStatus>;

export const PayoutStatus = z.enum(['pending', 'processing', 'paid', 'failed']);
export type PayoutStatus = z.infer<typeof PayoutStatus>;

// ============ AUTH SCHEMAS ============

export const RegisterRequest = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: UserRole,
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
});
export type RegisterRequest = z.infer<typeof RegisterRequest>;

export const LoginRequest = z.object({
  email: z.string().email(),
  password: z.string(),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const RefreshTokenRequest = z.object({
  refreshToken: z.string(),
});
export type RefreshTokenRequest = z.infer<typeof RefreshTokenRequest>;

export const AuthResponse = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number(),
  user: z.object({
    id: z.number(),
    email: z.string(),
    role: UserRole,
    firstName: z.string().nullable(),
    lastName: z.string().nullable(),
    stripeAccountStatus: StripeAccountStatus.nullable(),
    createdAt: z.string(),
  }),
});
export type AuthResponse = z.infer<typeof AuthResponse>;

// ============ USER SCHEMAS ============

export const UpdateUserRequest = z.object({
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
});
export type UpdateUserRequest = z.infer<typeof UpdateUserRequest>;

export const UserResponse = z.object({
  id: z.number(),
  email: z.string(),
  role: UserRole,
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  stripeAccountStatus: StripeAccountStatus.nullable(),
  createdAt: z.string(),
});
export type UserResponse = z.infer<typeof UserResponse>;

// ============ ERROR SCHEMAS ============

export const ErrorResponse = z.object({
  error: z.string(),
  message: z.string(),
  details: z.record(z.unknown()).optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

// ============ PAGINATION ============

export const PaginationParams = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
});
export type PaginationParams = z.infer<typeof PaginationParams>;

export const PaginatedResponse = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  });

// ============ JWT PAYLOAD ============

export interface JwtPayload {
  sub: number;
  email: string;
  role: UserRole;
  type: 'access' | 'refresh';
  iat: number;
  exp: number;
}

// ============ PRODUCT SCHEMAS ============

export const CreateProductRequest = z.object({
  categoryId: z.number().optional(),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  priceInCents: z.number().int().positive(),
  inventory: z.number().int().min(0).default(0),
  images: z.array(z.string().url()).optional(),
  status: ProductStatus.default('draft'),
});
export type CreateProductRequest = z.infer<typeof CreateProductRequest>;

export const UpdateProductRequest = z.object({
  categoryId: z.number().optional(),
  name: z.string().min(1).max(255).optional(),
  description: z.string().optional(),
  priceInCents: z.number().int().positive().optional(),
  inventory: z.number().int().min(0).optional(),
  images: z.array(z.string().url()).optional(),
  status: ProductStatus.optional(),
});
export type UpdateProductRequest = z.infer<typeof UpdateProductRequest>;

export const ProductResponse = z.object({
  id: z.number(),
  sellerId: z.number(),
  categoryId: z.number().nullable(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  priceInCents: z.number(),
  inventory: z.number(),
  images: z.array(z.string()).nullable(),
  status: ProductStatus,
  createdAt: z.string(),
  updatedAt: z.string(),
  seller: z
    .object({
      id: z.number(),
      firstName: z.string().nullable(),
      lastName: z.string().nullable(),
    })
    .optional(),
  category: z
    .object({
      id: z.number(),
      name: z.string(),
      slug: z.string(),
    })
    .nullable()
    .optional(),
});
export type ProductResponse = z.infer<typeof ProductResponse>;

export const ProductListParams = PaginationParams.extend({
  category: z.string().optional(),
  search: z.string().optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  status: ProductStatus.optional(),
});
export type ProductListParams = z.infer<typeof ProductListParams>;

// ============ CATEGORY SCHEMAS ============

export const CategoryResponse = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  parentId: z.number().nullable(),
});
export type CategoryResponse = z.infer<typeof CategoryResponse>;

// ============ CART SCHEMAS ============

export const AddToCartRequest = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive(),
});
export type AddToCartRequest = z.infer<typeof AddToCartRequest>;

export const UpdateCartItemRequest = z.object({
  quantity: z.number().int().positive(),
});
export type UpdateCartItemRequest = z.infer<typeof UpdateCartItemRequest>;

export const CartItemResponse = z.object({
  id: z.number(),
  productId: z.number(),
  quantity: z.number(),
  priceInCents: z.number(),
  product: ProductResponse.optional(),
});
export type CartItemResponse = z.infer<typeof CartItemResponse>;

export const CartResponse = z.object({
  id: z.number(),
  items: z.array(CartItemResponse),
  totalInCents: z.number(),
  itemCount: z.number(),
});
export type CartResponse = z.infer<typeof CartResponse>;

// ============ ORDER SCHEMAS ============

export const OrderItemResponse = z.object({
  id: z.number(),
  orderId: z.number(),
  productId: z.number(),
  sellerId: z.number(),
  quantity: z.number(),
  priceInCents: z.number(),
  status: OrderItemStatus,
  product: ProductResponse.optional(),
});
export type OrderItemResponse = z.infer<typeof OrderItemResponse>;

export const OrderResponse = z.object({
  id: z.number(),
  buyerId: z.number(),
  status: OrderStatus,
  totalInCents: z.number(),
  items: z.array(OrderItemResponse).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type OrderResponse = z.infer<typeof OrderResponse>;

export const CreateOrderResponse = z.object({
  order: OrderResponse,
  clientSecret: z.string(),
});
export type CreateOrderResponse = z.infer<typeof CreateOrderResponse>;

export const UpdateOrderItemStatusRequest = z.object({
  status: OrderItemStatus,
});
export type UpdateOrderItemStatusRequest = z.infer<typeof UpdateOrderItemStatusRequest>;

export const OrderListParams = PaginationParams.extend({
  status: OrderStatus.optional(),
});
export type OrderListParams = z.infer<typeof OrderListParams>;

export const SellerOrderListParams = PaginationParams.extend({
  status: OrderItemStatus.optional(),
});
export type SellerOrderListParams = z.infer<typeof SellerOrderListParams>;

export const InventoryConflictError = z.object({
  error: z.literal('INVENTORY_CONFLICT'),
  message: z.string(),
  conflictingItems: z.array(
    z.object({
      productId: z.number(),
      productName: z.string(),
      requestedQuantity: z.number(),
      availableQuantity: z.number(),
    })
  ),
});
export type InventoryConflictError = z.infer<typeof InventoryConflictError>;

// ============ PAYOUT SCHEMAS ============

export const PayoutResponse = z.object({
  id: z.number(),
  sellerId: z.number(),
  orderId: z.number(),
  grossAmountInCents: z.number(),
  commissionInCents: z.number(),
  netAmountInCents: z.number(),
  commissionRate: z.number(),
  status: PayoutStatus,
  createdAt: z.string(),
  paidAt: z.string().nullable(),
});
export type PayoutResponse = z.infer<typeof PayoutResponse>;

export const PayoutSummary = z.object({
  totalEarningsInCents: z.number(),
  totalCommissionInCents: z.number(),
  totalNetInCents: z.number(),
  pendingPayoutsInCents: z.number(),
  pendingPayoutsCount: z.number(),
});
export type PayoutSummary = z.infer<typeof PayoutSummary>;

export const PayoutListParams = PaginationParams.extend({
  status: PayoutStatus.optional(),
});
export type PayoutListParams = z.infer<typeof PayoutListParams>;
