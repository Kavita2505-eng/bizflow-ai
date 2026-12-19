import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SalesHistorySection } from '../components/SalesHistorySection'
import { useBizFlow } from '../context/bizFlowStore'
import { useToast } from '../context/toastStore'
import { formatINR, getProductUnit } from '../data/initialData'
import type { PaymentMethod, Product, Sale } from '../types/bizflow'
import {
  blockInvalidNumberKeys,
  MAX_NUMERIC_VALUE,
  validateNumberInput,
} from '../utils/validation'

interface CartEntry {
  productId: string
  quantity: number
}

export function POSPage() {
  const navigate = useNavigate()
  const { products, customers, sales, settings, completeSale } = useBizFlow()
  const toast = useToast()

  const [activeView, setActiveView] = useState<'terminal' | 'history'>('terminal')
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')

  const [cart, setCart] = useState<CartEntry[]>([])
  const [customerName, setCustomerName] = useState('Walk-in Customer')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash')
  const [paymentReference, setPaymentReference] = useState('')
  const [cashTendered, setCashTendered] = useState('')
  const [externalPaymentConfirmed, setExternalPaymentConfirmed] = useState(false)

  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null)
  const [isSubmittingSale, setIsSubmittingSale] = useState(false)
  const requestTokenRef = useRef(crypto.randomUUID())

  const matchedCustomer = useMemo(() => {
    const q = customerName.trim().toLowerCase()
    if (!q || q === 'walk-in customer') return null
    const matches = customers.filter((c) => c.name.trim().toLowerCase() === q)
    return matches.length === 1 ? matches[0] : null
  }, [customerName, customers])

  const categories = useMemo(() => {
    const set = new Set<string>(['All'])
    products.forEach((p) => set.add(p.category))
    return Array.from(set)
  }, [products])

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return products.filter((p) => {
      const matchesCat = categoryFilter === 'All' || p.category === categoryFilter
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      return matchesCat && matchesQuery
    })
  }, [products, searchTerm, categoryFilter])

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  )

  const cartDetails = useMemo(() => {
    return cart
      .map((entry) => {
        const product = productMap.get(entry.productId)
        if (!product) return null
        return {
          product,
          unit: getProductUnit(product),
          quantity: entry.quantity,
          lineTotal: Math.round(product.price * entry.quantity * 100) / 100,
          exceedsStock: entry.quantity > product.stock,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
  }, [cart, productMap])

  const subtotal = useMemo(
    () => cartDetails.reduce((sum, item) => sum + item.lineTotal, 0),
    [cartDetails]
  )

  const totalUnits = useMemo(
    () => cartDetails.reduce((sum, item) => sum + item.quantity, 0),
    [cartDetails]
  )

  const totalAmount = subtotal

  const cashTenderedNum = cashTendered.trim() ? Number(cashTendered) : null
  const cashChange =
    paymentMethod === 'Cash' &&
    cashTenderedNum !== null &&
    !Number.isNaN(cashTenderedNum)
      ? cashTenderedNum - totalAmount
      : null

  const getCartQuantity = (productId: string) =>
    cart.find((item) => item.productId === productId)?.quantity ?? 0

  const handleAddToCart = (product: Product) => {
    setCheckoutError(null)
    setLastCompletedSale(null)
    const unit = getProductUnit(product)

    if (product.stock <= 0) {
      setCheckoutError(`"${product.name}" is currently out of stock.`)
      return
    }

    const existingQty = getCartQuantity(product.id)
    if (existingQty >= product.stock) {
      setCheckoutError(
        `Cannot add more "${product.name}" — only ${product.stock} ${unit} available in inventory.`
      )
      return
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id)
      if (existing) {
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      }
      return [...prev, { productId: product.id, quantity: 1 }]
    })
  }

  const handleStepQuantity = (product: Product, delta: number) => {
    setCheckoutError(null)
    const unit = getProductUnit(product)
    const currentQty = getCartQuantity(product.id)
    const nextQty = Math.round((currentQty + delta) * 1000) / 1000

    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== product.id))
      return
    }

    if (delta > 0 && nextQty > product.stock) {
      setCheckoutError(
        `Insufficient stock for "${product.name}": only ${product.stock} ${unit} available.`
      )
      return
    }

    setCart((prev) =>
      prev.map((item) =>
        item.productId === product.id ? { ...item, quantity: nextQty } : item
      )
    )
  }

  const handleDirectQuantityChange = (product: Product, rawValue: string) => {
    setCheckoutError(null)
    if (rawValue.trim() === '') return
    const unit = getProductUnit(product)
    const check = validateNumberInput(rawValue, {
      fieldName: 'Quantity',
      min: unit === 'piece' ? 1 : 0.001,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: unit === 'piece' ? 0 : 3,
      integerOnly: unit === 'piece',
    })
    if (!check.ok) {
      setCheckoutError(check.error)
      return
    }

    setCart((prev) =>
      prev.map((item) =>
        item.productId === product.id ? { ...item, quantity: check.value } : item
      )
    )
  }

  const handleRemoveItem = (productId: string) => {
    setCheckoutError(null)
    setCart((prev) => prev.filter((item) => item.productId !== productId))
  }

  const handleClearCart = () => {
    setCheckoutError(null)
    setCart([])
    setCashTendered('')
    setPaymentReference('')
    setExternalPaymentConfirmed(false)
    requestTokenRef.current = crypto.randomUUID()
  }

  const handlePaymentMethodChange = (method: PaymentMethod) => {
    setPaymentMethod(method)
    setCheckoutError(null)
    setExternalPaymentConfirmed(false)
    setPaymentReference('')
    if (method !== 'Cash') {
      setCashTendered('')
    }
  }

  const handleCompleteSale = async () => {
    setCheckoutError(null)

    if (cartDetails.length === 0) {
      setCheckoutError('Add at least one product to the cart before completing a sale.')
      return
    }

    if (
      paymentMethod === 'Cash' &&
      cashTenderedNum !== null &&
      (Number.isNaN(cashTenderedNum) || cashTenderedNum < totalAmount)
    ) {
      setCheckoutError(
        `Cash received (${formatINR(Number.isNaN(cashTenderedNum) ? 0 : cashTenderedNum)}) is less than the total amount (${formatINR(totalAmount)}).`
      )
      return
    }

    if (
      (paymentMethod === 'UPI' || paymentMethod === 'Card') &&
      !externalPaymentConfirmed
    ) {
      setCheckoutError(
        `Please confirm that you verified the ${paymentMethod} payment externally. No live payment gateway is connected.`
      )
      return
    }

    setIsSubmittingSale(true)
    try {
      const result = await completeSale({
        items: cartDetails.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
        })),
        paymentMethod,
        paymentReference: paymentReference.trim() || undefined,
        customerId: matchedCustomer?.id,
        customerName: matchedCustomer?.name ?? (customerName.trim() || 'Walk-in Customer'),
        requestToken: requestTokenRef.current,
      })

      if (!result.ok) {
        setCheckoutError(result.error)
        toast.error(result.error)
        return
      }

      toast.success(`Sale ${result.sale.id} completed for ${formatINR(result.sale.totalAmount)}.`)
      setLastCompletedSale(result.sale)
      setCart([])
      setCashTendered('')
      setPaymentReference('')
      setExternalPaymentConfirmed(false)
      requestTokenRef.current = crypto.randomUUID()
    } finally {
      setIsSubmittingSale(false)
    }
  }

  return (
    <>
      <section className="panel report-controls-panel">
        <div className="page-toolbar no-margin">
          <div className="toolbar-filters">
            <button
              type="button"
              className={`tab-pill${activeView === 'terminal' ? ' active' : ''}`}
              onClick={() => setActiveView('terminal')}
            >
              POS Terminal
            </button>
            <button
              type="button"
              className={`tab-pill${activeView === 'history' ? ' active' : ''}`}
              onClick={() => setActiveView('history')}
            >
              Sales History ({sales.length})
            </button>
          </div>
          <div className="toolbar-actions-right">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => navigate('/sales-history')}
            >
              Open Full Sales History →
            </button>
          </div>
        </div>
      </section>

      {activeView === 'history' ? (
        <SalesHistorySection />
      ) : (
        <>
          <div className="local-storage-banner">
            <strong>Connected to PostgreSQL API:</strong> POS checkouts deduct inventory and save sales in Supabase PostgreSQL. Note: UPI and Card payments are recorded manually as unverified until a live payment gateway is integrated.
          </div>

          {lastCompletedSale && (
            <section className="panel sale-success-banner" role="status">
              <div>
                <span className="status completed">SALE COMPLETED</span>
                <h3>
                  {lastCompletedSale.id} recorded for {formatINR(lastCompletedSale.totalAmount)}
                </h3>
                <p>
                  {lastCompletedSale.items.length} product(s) deducted from inventory ·{' '}
                  Method: <strong>{lastCompletedSale.paymentMethod}</strong> ·{' '}
                  Status: <strong>{lastCompletedSale.paymentStatus}</strong>
                </p>
              </div>
              <div className="sale-success-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setActiveView('history')}
                >
                  View in Sales History
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setLastCompletedSale(null)}
                >
                  Dismiss
                </button>
              </div>
            </section>
          )}

          <section className="pos-grid">
            <article className="panel pos-catalog-panel">
              <div className="panel-heading">
                <div>
                  <h3>Inventory Catalog</h3>
                  <p>Search and add available products to the billing cart</p>
                </div>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => navigate('/inventory')}
                >
                  Manage Inventory →
                </button>
              </div>

              <div className="page-toolbar">
                <div className="toolbar-filters">
                  <input
                    type="search"
                    className="form-input toolbar-search"
                    placeholder="Search product name, SKU, or category..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    aria-label="Search POS products"
                  />
                  <select
                    className="form-select"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter POS catalog by category"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat === 'All' ? 'All Categories' : cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pos-product-grid">
                {filteredProducts.length === 0 ? (
                  <p className="empty-hint">
                    No inventory products match &ldquo;{searchTerm}&rdquo;.
                  </p>
                ) : (
                  filteredProducts.map((product) => {
                    const unit = getProductUnit(product)
                    const inCart = getCartQuantity(product.id)
                    const outOfStock = product.stock <= 0
                    const maxReached = !outOfStock && inCart >= product.stock
                    const isLow =
                      product.stock > 0 && product.stock < settings.lowStockThreshold

                    return (
                      <div key={product.id} className="pos-product-card">
                        <div className="pos-product-top">
                          <code className="sku-badge">{product.sku}</code>
                          <span
                            className={`status ${
                              outOfStock
                                ? 'out-of-stock'
                                : isLow
                                  ? 'pending'
                                  : 'completed'
                            }`}
                          >
                            {outOfStock
                              ? 'Out of stock'
                              : `${product.stock} ${unit} in stock`}
                          </span>
                        </div>
                        <h4>{product.name}</h4>
                        <small className="pos-product-category">
                          {product.category} · Unit: {unit}
                        </small>
                        <div className="pos-product-bottom">
                          <strong className="pos-price">
                            {formatINR(product.price)}
                            {unit !== 'piece' ? ` / ${unit}` : ''}
                          </strong>
                          <button
                            type="button"
                            className="primary-btn pos-add-btn"
                            disabled={outOfStock}
                            onClick={() => handleAddToCart(product)}
                          >
                            {outOfStock
                              ? 'Out of Stock'
                              : maxReached
                                ? `Max (${inCart})`
                                : inCart > 0
                                  ? `Add (+1 · ${inCart})`
                                  : '+ Add'}
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </article>

            <article className="panel pos-cart-panel">
              <div className="panel-heading">
                <div>
                  <h3>Billing Cart</h3>
                  <p>
                    {totalUnits} unit{totalUnits === 1 ? '' : 's'} across{' '}
                    {cartDetails.length} item{cartDetails.length === 1 ? '' : 's'}
                  </p>
                </div>
                {cartDetails.length > 0 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={handleClearCart}
                  >
                    Clear Cart
                  </button>
                )}
              </div>

              <div className="form-field pos-customer-field">
                <label htmlFor="pos-customer">Customer</label>
                <input
                  id="pos-customer"
                  type="text"
                  className="form-input"
                  list="pos-customer-list"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Walk-in Customer"
                />
                <datalist id="pos-customer-list">
                  <option value="Walk-in Customer" />
                  {customers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
                {matchedCustomer && (
                  <small className="field-hint">
                    Linked customer: <strong>{matchedCustomer.name}</strong> · Orders:{' '}
                    {matchedCustomer.ordersCount} · Total Spent:{' '}
                    {formatINR(matchedCustomer.totalSpent)}
                  </small>
                )}
              </div>

              {checkoutError && (
                <div className="form-error pos-error" role="alert">
                  {checkoutError}
                </div>
              )}

              <div className="pos-cart-items">
                {cartDetails.length === 0 ? (
                  <div className="pos-empty-cart">
                    <p>Your billing cart is empty.</p>
                    <small>Select products from the catalog to start billing.</small>
                  </div>
                ) : (
                  cartDetails.map(({ product, unit, quantity, lineTotal, exceedsStock }) => (
                    <div
                      key={product.id}
                      className={`pos-cart-row${exceedsStock ? ' stock-exceeded' : ''}`}
                    >
                      <div className="pos-cart-info">
                        <strong>{product.name}</strong>
                        <small>
                          {formatINR(product.price)} / {unit} · Stock: {product.stock} {unit}
                        </small>
                        {exceedsStock && (
                          <span className="pos-stock-warn">
                            Exceeds available stock ({product.stock} {unit})
                          </span>
                        )}
                      </div>

                      <div className="pos-qty-controls">
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => handleStepQuantity(product, -1)}
                          aria-label={`Decrease quantity for ${product.name}`}
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={unit === 'piece' ? '1' : '0.1'}
                          step={unit === 'piece' ? '1' : '0.1'}
                          className="qty-input"
                          value={quantity}
                          onChange={(e) =>
                            handleDirectQuantityChange(product, e.target.value)
                          }
                          aria-label={`Quantity for ${product.name}`}
                        />
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => handleStepQuantity(product, 1)}
                          aria-label={`Increase quantity for ${product.name}`}
                        >
                          +
                        </button>
                      </div>

                      <div className="pos-line-right">
                        <strong>{formatINR(lineTotal)}</strong>
                        <button
                          type="button"
                          className="action-btn delete-btn"
                          onClick={() => handleRemoveItem(product.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="pos-totals">
                <div className="pos-total-row">
                  <span>Subtotal</span>
                  <span>{formatINR(subtotal)}</span>
                </div>
                <div className="pos-total-row grand">
                  <strong>Total Amount</strong>
                  <strong>{formatINR(totalAmount)}</strong>
                </div>
              </div>

              <div className="pos-payment-section">
                <label className="pos-section-label">Payment Method</label>
                <div className="payment-methods-grid" role="group" aria-label="Payment method">
                  {(['Cash', 'UPI', 'Card'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      className={`payment-method-btn${
                        paymentMethod === method ? ' active' : ''
                      }`}
                      onClick={() => handlePaymentMethodChange(method)}
                    >
                      {method}
                    </button>
                  ))}
                </div>

                {paymentMethod === 'Cash' ? (
                  <div className="payment-details-box">
                    <div className="form-field">
                      <label htmlFor="cash-tendered">
                        Cash Received (₹, optional)
                      </label>
                      <input
                        id="cash-tendered"
                        type="number"
                        min="0"
                        max={MAX_NUMERIC_VALUE}
                        step="0.01"
                        className="form-input"
                        placeholder={String(totalAmount)}
                        value={cashTendered}
                        onKeyDown={blockInvalidNumberKeys}
                        onChange={(e) => setCashTendered(e.target.value)}
                      />
                    </div>
                    {cashChange !== null && (
                      <p className={cashChange >= 0 ? 'positive-note' : 'warn-note'}>
                        {cashChange >= 0
                          ? `Change Due: ${formatINR(cashChange)}`
                          : `Short by ${formatINR(Math.abs(cashChange))}`}
                      </p>
                    )}
                    <small className="payment-mode-note">
                      Status saved as: <strong>Recorded (Cash)</strong>
                    </small>
                  </div>
                ) : (
                  <div className="payment-details-box unverified-box">
                    <div className="unverified-notice">
                      <strong>Unverified Recording Only (No Live Gateway)</strong>
                      <p>
                        BizFlow AI is not connected to a {paymentMethod} payment gateway. Verify the payment on your external {paymentMethod === 'UPI' ? 'UPI app' : 'POS card terminal'} before completing. This sale will be saved as{' '}
                        <strong>Recorded (Unverified — No Gateway)</strong>.
                      </p>
                    </div>
                    <div className="form-field">
                      <label htmlFor="payment-ref">
                        {paymentMethod === 'UPI'
                          ? 'UPI Reference / UTR (optional manual note)'
                          : 'Card Slip Ref / Last 4 Digits (optional manual note)'}
                      </label>
                      <input
                        id="payment-ref"
                        type="text"
                        className="form-input"
                        placeholder={
                          paymentMethod === 'UPI' ? 'e.g. UTR 43219876' : 'e.g. **** 4242'
                        }
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                      />
                    </div>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={externalPaymentConfirmed}
                        onChange={(e) =>
                          setExternalPaymentConfirmed(e.target.checked)
                        }
                      />
                      <span>
                        I verified the {paymentMethod} payment externally (record locally as unverified)
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="primary-btn pos-checkout-btn"
                disabled={cartDetails.length === 0 || isSubmittingSale}
                onClick={handleCompleteSale}
              >
                {isSubmittingSale
                  ? 'Processing Sale...'
                  : paymentMethod === 'Cash'
                    ? `Complete Cash Sale · ${formatINR(totalAmount)}`
                    : `Record ${paymentMethod} Sale (Unverified) · ${formatINR(totalAmount)}`}
              </button>
            </article>
          </section>
        </>
      )}
    </>
  )
}
