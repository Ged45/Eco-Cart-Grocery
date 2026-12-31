import { CATEGORIES, MOCK_PRODUCTS } from '../assets/products.js';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  '/api/v1'
).replace(/\/$/, '');

function normalizeProduct(item) {
  const categoryName =
    typeof item.category === 'string' ? item.category : item.category?.name || '';
  const price =
    typeof item.price === 'number'
      ? item.price
      : typeof item.priceCents === 'number'
        ? Number((item.priceCents / 100).toFixed(2))
        : 0;

  return {
    id: item.legacyId || item.id,
    uuid: item.id,
    slug: item.slug,
    name: item.name,
    description: item.description || '',
    category: categoryName,
    categorySlug:
      typeof item.category === 'object' ? item.category?.slug : categoryName.toLowerCase(),
    price,
    priceCents: item.priceCents ?? Math.round(price * 100),
    unit: item.unit,
    image: item.imageUrl || item.image || '',
    organic: Boolean(item.organic),
    stock: typeof item.stock === 'number' ? item.stock : item.outOfStock ? 0 : 20,
    outOfStock:
      typeof item.outOfStock === 'boolean'
        ? item.outOfStock
        : typeof item.stock === 'number'
          ? item.stock <= 0
          : false,
  };
}

function toQueryString(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const str = search.toString();
  return str ? `?${str}` : '';
}

async function fetchJson(path) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `Request failed with status ${response.status}`);
  }
  return response.json();
}

export async function getCategories() {
  try {
    const data = await fetchJson('/categories');
    return { items: data, isFallback: false };
  } catch {
    const items = CATEGORIES.filter((c) => c !== 'All').map((name) => ({
      id: name.toLowerCase(),
      slug: name.toLowerCase(),
      name,
      productCount: MOCK_PRODUCTS.filter((p) => p.category === name).length,
    }));
    return { items, isFallback: true };
  }
}

export async function getProducts(params = {}) {
  try {
    const data = await fetchJson(`/products${toQueryString(params)}`);
    const rawItems = Array.isArray(data) ? data : data.items || [];
    return {
      items: rawItems.map(normalizeProduct),
      meta: data.meta || { total: rawItems.length, page: 1, limit: rawItems.length, totalPages: 1 },
      isFallback: false,
    };
  } catch {
    const filtered = MOCK_PRODUCTS.filter((product) => {
      const cat = params.category;
      const matchesCategory =
        !cat || cat === 'All' || product.category.toLowerCase() === cat.toLowerCase();
      const term = (params.q || '').trim().toLowerCase();
      const matchesSearch = !term || product.name.toLowerCase().includes(term);
      const matchesOrganic = params.organic ? product.organic : true;
      return matchesCategory && matchesSearch && matchesOrganic;
    }).map(normalizeProduct);

    return {
      items: filtered,
      meta: { total: filtered.length, page: 1, limit: filtered.length, totalPages: 1 },
      isFallback: true,
    };
  }
}

export async function getProductByIdOrSlug(idOrSlug) {
  try {
    const data = await fetchJson(`/products/${encodeURIComponent(idOrSlug)}`);
    return { item: normalizeProduct(data), isFallback: false };
  } catch {
    const found = MOCK_PRODUCTS.find((p) => p.id === String(idOrSlug));
    return { item: found ? normalizeProduct(found) : null, isFallback: true };
  }
}
