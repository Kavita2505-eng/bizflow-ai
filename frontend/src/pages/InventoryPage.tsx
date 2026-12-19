import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { useToast } from '../context/toastStore'
import { formatINR, getProductUnit, isWeightBasedRice } from '../data/initialData'
import type { Product, ProductUnit } from '../types/bizflow'
import {
  blockInvalidNumberKeys,
  MAX_NUMERIC_VALUE,
  sanitizeUserError,
  validateNumberInput,
} from '../utils/validation'

const CATEGORIES = [
  'Clothing',
  'Footwear',
  'Accessories',
  'Electronics',
  'Home & Living',
  'Beverage',
  'Other',
]

const CUSTOM_CATEGORY_VALUE = '__custom__'

const UNITS: ProductUnit[] = ['piece', 'kg', 'litre']

interface ProductFormState {
  name: string
  sku: string
  category: string
  unit: ProductUnit
  price: string
  stock: string
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  sku: '',
  category: 'Clothing',
  unit: 'piece',
  price: '',
  stock: '',
}

export function InventoryPage() {
  const { currentUser, products, settings, addProduct, updateProduct, deleteProduct } = useBizFlow()
  const toast = useToast()
  const isAdmin = currentUser?.role === 'ADMIN'

  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all')

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [formState, setFormState] = useState<ProductFormState>(EMPTY_FORM)
  const [customCategory, setCustomCategory] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [productToDelete, setProductToDelete] = useState<Product | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const modalCategories = useMemo(() => {
    const set = new Set<string>(CATEGORIES)
    products.forEach((p) => {
      if (p.category.trim()) set.add(p.category.trim())
    })
    return Array.from(set)
  }, [products])

  const availableCategories = useMemo(
    () => ['All', ...modalCategories],
    [modalCategories]
  )

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return products.filter((product) => {
      const matchesSearch =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q)

      const matchesCategory =
        categoryFilter === 'All' || product.category === categoryFilter

      const matchesStock =
        stockFilter === 'all' ||
        (stockFilter === 'in_stock' && product.stock >= settings.lowStockThreshold) ||
        (stockFilter === 'low_stock' &&
          product.stock > 0 &&
          product.stock < settings.lowStockThreshold) ||
        (stockFilter === 'out_of_stock' && product.stock === 0)

      return matchesSearch && matchesCategory && matchesStock
    })
  }, [products, searchTerm, categoryFilter, stockFilter, settings.lowStockThreshold])

  const summary = useMemo(() => {
    const totalUnits = products.reduce((sum, p) => sum + p.stock, 0)
    const lowStock = products.filter(
      (p) => p.stock < settings.lowStockThreshold
    ).length
    const inventoryValue = products.reduce((sum, p) => sum + p.price * p.stock, 0)

    return {
      totalSkus: products.length,
      totalUnits,
      lowStock,
      inventoryValue,
    }
  }, [products, settings.lowStockThreshold])

  const openAddModal = () => {
    setEditingProduct(null)
    setFormState(EMPTY_FORM)
    setCustomCategory('')
    setFormError(null)
    setIsFormOpen(true)
  }

  const openEditModal = (product: Product) => {
    setEditingProduct(product)
    setFormState({
      name: product.name,
      sku: product.sku,
      category: product.category,
      unit: getProductUnit(product),
      price: String(product.price),
      stock: String(product.stock),
    })
    setCustomCategory('')
    setFormError(null)
    setIsFormOpen(true)
  }

  const closeFormModal = () => {
    setIsFormOpen(false)
    setEditingProduct(null)
    setCustomCategory('')
    setFormError(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const name = formState.name.trim()
    const sku = formState.sku.trim().toUpperCase()
    const category =
      formState.category === CUSTOM_CATEGORY_VALUE
        ? customCategory.trim()
        : formState.category.trim()

    if (!name) {
      setFormError('Please enter a product name.')
      return
    }
    if (!sku) {
      setFormError('Please enter a valid product code (SKU).')
      return
    }
    if (!category) {
      setFormError('Please select or enter a product category.')
      return
    }

    const priceCheck = validateNumberInput(formState.price, {
      fieldName: 'Selling price',
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 2,
    })
    if (!priceCheck.ok) {
      setFormError(priceCheck.error)
      return
    }

    const effectiveUnit =
      isWeightBasedRice({ name, sku }) && formState.unit === 'piece'
        ? 'kg'
        : formState.unit

    const stockCheck = validateNumberInput(formState.stock, {
      fieldName: `Stock quantity (${effectiveUnit})`,
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: effectiveUnit === 'piece' ? 0 : 3,
      integerOnly: effectiveUnit === 'piece',
    })
    if (!stockCheck.ok) {
      setFormError(stockCheck.error)
      return
    }

    const duplicateSku = products.some(
      (p) =>
        p.sku.toLowerCase() === sku.toLowerCase() &&
        p.id !== editingProduct?.id
    )
    if (duplicateSku) {
      setFormError(`Product code "${sku}" is already used. Please choose another.`)
      return
    }

    const payload = {
      name,
      sku,
      category,
      unit: effectiveUnit,
      price: priceCheck.value,
      stock: stockCheck.value,
      ...(editingProduct?.purchaseCost !== undefined
        ? { purchaseCost: editingProduct.purchaseCost }
        : {}),
    }

    setIsSubmitting(true)
    setFormError(null)
    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, payload)
        toast.success(`Updated "${name}".`)
      } else {
        await addProduct(payload)
        toast.success(`Added "${name}" to your inventory.`)
      }
      closeFormModal()
    } catch (err) {
      const msg = sanitizeUserError(err, 'Unable to save product.')
      setFormError(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const confirmDelete = async () => {
    if (!productToDelete) return
    setIsSubmitting(true)
    setDeleteError(null)
    try {
      const removedName = productToDelete.name
      await deleteProduct(productToDelete.id)
      setProductToDelete(null)
      toast.info(`Removed "${removedName}" from inventory.`)
    } catch (err) {
      const msg = sanitizeUserError(err, 'Unable to remove product.')
      setDeleteError(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const getStockBadge = (stock: number, unit: ProductUnit = 'piece') => {
    if (stock === 0) {
      return { className: 'status out-of-stock', label: `0 ${unit} · Out of stock` }
    }
    if (stock < settings.lowStockThreshold) {
      return { className: 'status pending', label: `${stock} ${unit} · Low stock` }
    }
    return { className: 'status completed', label: `${stock} ${unit} · In stock` }
  }

  return (
    <>
      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Total Products</span>
            <div className="stat-icon">▣</div>
          </div>
          <h2>{summary.totalSkus}</h2>
          <p>Active catalog SKUs</p>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span>Units in Stock</span>
            <div className="stat-icon">▤</div>
          </div>
          <h2>{summary.totalUnits.toLocaleString('en-IN')}</h2>
          <p>Across all categories</p>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span>Low Stock Alerts</span>
            <div className="stat-icon">⚠</div>
          </div>
          <h2>{summary.lowStock}</h2>
          <p>Below {settings.lowStockThreshold} units</p>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span>Inventory Value</span>
            <div className="stat-icon">₹</div>
          </div>
          <h2>{formatINR(summary.inventoryValue)}</h2>
          <p>Total stock valuation</p>
        </article>
      </section>

      <section className="panel">
        <div className="page-toolbar">
          <div className="toolbar-filters">
            <input
              type="search"
              className="form-input toolbar-search"
              placeholder="Search by product name or SKU..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search products"
            />
            <select
              className="form-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
            >
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
            <select
              className="form-select"
              value={stockFilter}
              onChange={(e) =>
                setStockFilter(
                  e.target.value as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock'
                )
              }
              aria-label="Filter by stock level"
            >
              <option value="all">All Stock Levels</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock (&lt;{settings.lowStockThreshold})</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
          </div>

          <button type="button" className="primary-btn" onClick={openAddModal}>
            + Add Product
          </button>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>PRODUCT NAME</th>
                <th>SKU</th>
                <th>CATEGORY</th>
                <th>PRICE</th>
                <th>STOCK</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-table-cell">
                    No products match your current filters. Click &ldquo;+ Add Product&rdquo; to add one.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const unit = getProductUnit(product)
                  const badge = getStockBadge(product.stock, unit)
                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="table-product-cell">
                          <span className="product-mini-icon">▦</span>
                          <strong>{product.name}</strong>
                        </div>
                      </td>
                      <td>
                        <code className="sku-badge">{product.sku}</code>
                      </td>
                      <td>{product.category}</td>
                      <td>
                        <strong>
                          {formatINR(product.price)}
                          {unit !== 'piece' ? ` / ${unit}` : ''}
                        </strong>
                        {product.purchaseCost !== undefined && (
                          <div className="cost-subline">
                            Cost: {formatINR(product.purchaseCost)}
                            {unit !== 'piece' ? ` / ${unit}` : ''}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={badge.className}>{badge.label}</span>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="action-btn edit-btn"
                            onClick={() => openEditModal(product)}
                          >
                            Edit
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              className="action-btn delete-btn"
                              onClick={() => {
                                setDeleteError(null)
                                setProductToDelete(product)
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        isOpen={isFormOpen}
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        subtitle={
          editingProduct
            ? `Updating details for ${editingProduct.name}`
            : 'Fill in the product details to add it to inventory.'
        }
        onClose={closeFormModal}
      >
        <form className="modal-form" onSubmit={handleSubmit}>
          {formError && <div className="form-error">{formError}</div>}

          <div className="form-field">
            <label htmlFor="product-name">Product Name</label>
            <input
              id="product-name"
              type="text"
              className="form-input"
              placeholder="e.g. Classic Cotton Hoodie"
              value={formState.name}
              onChange={(e) => {
                const nextName = e.target.value
                setFormState((prev) => ({
                  ...prev,
                  name: nextName,
                  unit:
                    !editingProduct &&
                    isWeightBasedRice({ name: nextName, sku: prev.sku })
                      ? 'kg'
                      : prev.unit,
                }))
              }}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="product-sku">SKU</label>
              <input
                id="product-sku"
                type="text"
                className="form-input"
                placeholder="e.g. SKU-CLT-405"
                value={formState.sku}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, sku: e.target.value }))
                }
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="product-category">Category</label>
              <select
                id="product-category"
                className="form-select full-width"
                value={formState.category}
                onChange={(e) => {
                  const val = e.target.value
                  setFormState((prev) => ({ ...prev, category: val }))
                  if (val !== CUSTOM_CATEGORY_VALUE) {
                    setCustomCategory('')
                  }
                }}
              >
                {modalCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value={CUSTOM_CATEGORY_VALUE}>+ Custom Category...</option>
              </select>
              {formState.category === CUSTOM_CATEGORY_VALUE && (
                <input
                  id="product-custom-category"
                  type="text"
                  className="form-input custom-category-input"
                  placeholder="Enter custom category (e.g. Snacks)"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  aria-label="Custom category"
                  required
                />
              )}
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="product-price">Selling Price (₹)</label>
              <input
                id="product-price"
                type="number"
                min="0"
                max={MAX_NUMERIC_VALUE}
                step="0.01"
                className="form-input"
                placeholder="e.g. 1499 (max 9,999,999)"
                value={formState.price}
                onKeyDown={blockInvalidNumberKeys}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, price: e.target.value }))
                }
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="product-stock">Stock Quantity ({formState.unit})</label>
              <input
                id="product-stock"
                type="number"
                min="0"
                max={MAX_NUMERIC_VALUE}
                step={formState.unit === 'piece' ? '1' : '0.01'}
                className="form-input"
                placeholder="e.g. 50 (max 9,999,999)"
                value={formState.stock}
                onKeyDown={blockInvalidNumberKeys}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, stock: e.target.value }))
                }
                required
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="product-unit">Unit</label>
            <select
              id="product-unit"
              className="form-select full-width"
              value={formState.unit}
              onChange={(e) =>
                setFormState((prev) => ({
                  ...prev,
                  unit: e.target.value as ProductUnit,
                }))
              }
            >
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={closeFormModal}
            >
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : editingProduct
                  ? 'Save Changes'
                  : 'Add Product'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(productToDelete)}
        title="Delete Product"
        subtitle="This action removes the product from your inventory list."
        onClose={() => {
          setDeleteError(null)
          setProductToDelete(null)
        }}
      >
        {deleteError && <div className="form-error">{deleteError}</div>}
        <p className="confirm-text">
          Are you sure you want to delete{' '}
          <strong>{productToDelete?.name}</strong> (
          <code>{productToDelete?.sku}</code>)?
        </p>
        <div className="modal-footer">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => {
              setDeleteError(null)
              setProductToDelete(null)
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="danger-btn"
            disabled={isSubmitting}
            onClick={confirmDelete}
          >
            {isSubmitting ? 'Deleting...' : 'Delete Product'}
          </button>
        </div>
      </Modal>
    </>
  )
}
