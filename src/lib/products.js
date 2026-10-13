import { supabase } from './supabase'
import { discountedPrice } from './pricing'

// Reading products from the database and turning them into the shape the product cards use.

export const UNITS = ['kg', 'sack', 'cavan']
export const IMAGE_BUCKET = 'product-images'
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5 MB, same limit as the storage bucket
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const PRODUCT_COLUMNS =
  'product_id, user_id, category_id, product_name, description, price, unit, stock, image_url, ' +
  'harvest_season, expected_harvest_start, expected_harvest_end, produce_condition, discount_percentage, ' +
  'is_active, created_at, categories ( category_name, slug )'

// Approved farmers (public fields only), as a lookup: user_id -> { full_name, farm_name, ... }
export async function fetchFarmerDirectory() {
  const { data, error } = await supabase.rpc('farmer_directory')
  if (error) throw error
  return Object.fromEntries(data.map((farmer) => [farmer.user_id, farmer]))
}

// Products buyers can see: active products of approved farmers
export async function fetchMarketplaceProducts() {
  const [farmers, result] = await Promise.all([
    fetchFarmerDirectory(),
    supabase.from('products').select(PRODUCT_COLUMNS).eq('is_active', true).order('created_at', { ascending: false }),
  ])
  if (result.error) throw result.error
  return result.data.filter((row) => farmers[row.user_id]).map((row) => toCardProduct(row, farmers[row.user_id]))
}

// One product for the product details page (null if it is hidden or the farmer is not approved)
export async function fetchProduct(productId) {
  const [farmers, result] = await Promise.all([
    fetchFarmerDirectory(),
    supabase.from('products').select(PRODUCT_COLUMNS).eq('product_id', productId).maybeSingle(),
  ])
  if (result.error) throw result.error
  const row = result.data
  if (!row || !row.is_active || !farmers[row.user_id]) return null
  return { ...toCardProduct(row, farmers[row.user_id]), farmer: farmers[row.user_id] }
}

// Fresh prices and stock for the products in the cart (used by Checkout)
export async function fetchProductsByIds(ids) {
  if (ids.length === 0) return []
  const [farmers, result] = await Promise.all([
    fetchFarmerDirectory(),
    supabase.from('products').select(PRODUCT_COLUMNS).in('product_id', ids),
  ])
  if (result.error) throw result.error
  return result.data.filter((row) => row.is_active && farmers[row.user_id]).map((row) => toCardProduct(row, farmers[row.user_id]))
}

// Farmer and admin screens also read created_by (who posted it: the farmer, or an admin who helped).
// Needs supabase/06_admin_assisted_products.sql.
export const MANAGE_COLUMNS = PRODUCT_COLUMNS + ', created_by'

// All of the logged-in farmer's own products (including hidden ones)
export async function fetchMyProducts(userId) {
  const { data, error } = await supabase
    .from('products')
    .select(MANAGE_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function fetchCategories() {
  const { data, error } = await supabase.from('categories').select('category_id, category_name, slug').order('category_id')
  if (error) throw error
  return data
}

// Database row -> product card / cart item
export function toCardProduct(row, farmer) {
  const price = Number(row.price)
  const discount = Number(row.discount_percentage) || 0
  return {
    id: row.product_id,
    name: row.product_name,
    description: row.description,
    crop: row.categories?.slug ?? '',
    cropName: row.categories?.category_name ?? '',
    price,
    finalPrice: row.produce_condition === 'Ugly' ? discountedPrice(price, discount) : price,
    unit: row.unit,
    stock: row.stock,
    condition: row.produce_condition,
    discount,
    image: row.image_url || '',
    farmerId: row.user_id,
    farmName: farmer?.farm_name || farmer?.full_name || '',
    harvestSeason: row.harvest_season,
    harvestStart: row.expected_harvest_start,
    harvestEnd: row.expected_harvest_end,
  }
}

// Upload a product photo into the farmer's own folder and return its public web address
export async function uploadProductImage(userId, file) {
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type]
  const path = `${userId}/${Date.now()}.${extension}`
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
}

// Delete an old photo we uploaded earlier (ignored if the address is not one of ours)
export async function removeProductImage(publicUrl) {
  const marker = `/${IMAGE_BUCKET}/`
  if (!publicUrl || !publicUrl.includes(marker)) return
  const path = decodeURIComponent(publicUrl.split(marker)[1])
  await supabase.storage.from(IMAGE_BUCKET).remove([path])
}

// One product with every field, for the admin's edit form (admins may read any product)
export async function fetchProductForEdit(productId) {
  const { data, error } = await supabase.from('products').select(MANAGE_COLUMNS).eq('product_id', productId).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This product no longer exists.')
  return data
}
