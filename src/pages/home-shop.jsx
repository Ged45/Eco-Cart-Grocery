import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Leaf } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import ProductCard from "../components/ProductsCard.jsx";
import { getCategories, getProducts } from "../services/catalogueApi.js";

const DEFAULT_CATEGORIES = ["All"];

const HomeShop = () => {
  const [searchParams] = useSearchParams();
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [organicOnly, setOrganicOnly] = useState(false);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isFallback, setIsFallback] = useState(false);

  useEffect(() => {
    let active = true;
    getCategories().then(({ items, isFallback: fallback }) => {
      if (!active) return;
      setCategories(["All", ...items.map((c) => c.name)]);
      setIsFallback(fallback);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const categoryParam = searchParams.get("category");
    const organicParam = searchParams.get("organic");

    setSelectedCategory(categoryParam || "All");
    setOrganicOnly(organicParam === "true");
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      getProducts({
        q: search.trim() || undefined,
        category: selectedCategory !== "All" ? selectedCategory : undefined,
        organic: organicOnly ? true : undefined,
        limit: 50,
      })
        .then(({ items, isFallback: fallback }) => {
          if (!active) return;
          setProducts(items);
          setIsFallback(fallback);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, selectedCategory, organicOnly]);

  return (
    <div
      className="flex flex-col bg-green-50 min-h-screen
                    px-4 sm:px-6 md:px-10 lg:px-20 xl:px-32
                    py-6 sm:py-8 md:py-10"
    >
      {/* Header */}
      <h1 className="text-xl sm:text-2xl md:text-3xl font-bold mb-2">
        Browse Products
      </h1>
      <h2 className="text-sm sm:text-base text-gray-500 max-w-2xl mb-4">
        Discover fresh, sustainable groceries delivered to your door
      </h2>

      {isFallback && (
        <p className="mb-4 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 max-w-2xl">
          Showing demo catalogue data (API server is currently unreachable).
        </p>
      )}

      <div className="relative w-full mb-8">
        <Search
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          size={18}
        />

        <input
          type="text"
          placeholder="Search products..."
          className="w-full pl-10 pr-3 py-2 sm:py-3 rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-1 focus:ring-green-500 transition"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Categories */}
      <div className="flex gap-2 flex-wrap mb-4">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-3 sm:px-4 py-1 text-xs sm:text-sm rounded-full transition
    ${
      selectedCategory.toLowerCase() === cat.toLowerCase()
        ? "bg-green-600 text-white "
        : "bg-white border border-gray-300 hover:border-green-500"
    }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Organic Filter */}
      <div className="flex flex-row mb-6 items-center gap-4 mt-2">
        <button
          onClick={() => setOrganicOnly(!organicOnly)}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm transition
    ${
      organicOnly
        ? "bg-green-100 text-green-700 border border-green-400"
        : "bg-white border border-gray-300 text-black hover:border-green-500"
    }`}
        >
          <Leaf size={16} />
          Organic Only
        </button>
        {/* Product Count */}
        <p className="text-gray-500 text-sm">
          {loading ? "Loading..." : `${products.length} products found`}
        </p>
      </div>

      {/* Grid */}
      <motion.div
        layout
        className="grid gap-4 sm:gap-6
                   grid-cols-1 
                   sm:grid-cols-2 
                   md:grid-cols-3 
                   lg:grid-cols-4"
      >
        <AnimatePresence>
          {products.map((product) => (
            <motion.div
              key={product.id}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{
                duration: 0.3,
                layout: { type: "spring", stiffness: 120, damping: 20 },
              }}
            >
              <ProductCard product={product} />
            </motion.div>
          ))}
        </AnimatePresence>
      </motion.div>

      {!loading && products.length === 0 && (
        <div className="text-center py-16 text-gray-500">
          No products matched your search and filter criteria.
        </div>
      )}
    </div>
  );
};

export default HomeShop;
