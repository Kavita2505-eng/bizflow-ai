import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { askAIAssistantApi } from '../api/bizflowApi'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR } from '../data/initialData'
import type { ChatMessage } from '../types/bizflow'

const QUICK_PROMPTS = [
  'Which products need restocking?',
  'Summarize my revenue & orders',
  'Who are my top VIP customers?',
  'Analyze inventory value by category',
]

export function AIAssistantPage() {
  const navigate = useNavigate()
  const { currentUser, products, orders, sales, customers, employees, settings } =
    useBizFlow()

  const lowStock = useMemo(
    () => products.filter((p) => p.stock < settings.lowStockThreshold),
    [products, settings.lowStockThreshold]
  )

  const totalOrderRevenue = useMemo(
    () =>
      orders.reduce((sum, o) => sum + o.amount, 0) +
      sales.reduce((sum, s) => sum + s.totalAmount, 0),
    [orders, sales]
  )

  const inventoryValue = useMemo(
    () => products.reduce((sum, p) => sum + p.price * p.stock, 0),
    [products]
  )

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'msg-welcome',
      sender: 'assistant',
      text: `Hello! I'm BizFlow AI. I'm tracking ${products.length} products, ${orders.length} orders, ${sales.length} POS sales, and ${customers.length} customers. Ask me anything about restocking, revenue, or operations.`,
      timestamp: 'Just now',
    },
  ])
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [assistantNotice, setAssistantNotice] = useState<string | null>(null)
  const msgIdRef = useRef(1)

  const buildReply = (promptText: string): string => {
    const q = promptText.toLowerCase()

    if (q.includes('restock') || q.includes('stock') || q.includes('low')) {
      if (lowStock.length === 0) {
        return `Great news! All ${products.length} products currently have at least ${settings.lowStockThreshold} units in stock.`
      }
      const list = lowStock
        .map((p) => `${p.name} (${p.sku}: ${p.stock} left)`)
        .join(', ')
      return `You have ${lowStock.length} product(s) below your threshold of ${settings.lowStockThreshold} units: ${list}. I recommend placing a restock order soon to prevent lost sales.`
    }

    if (q.includes('revenue') || q.includes('order') || q.includes('sales')) {
      const completed = orders.filter((o) => o.status === 'Completed').length
      const pending = orders.filter((o) => o.status !== 'Completed').length
      return `Your tracked transactions total ${formatINR(totalOrderRevenue)} across ${orders.length} orders (${completed} completed, ${pending} pending/processing) and ${sales.length} POS sales.`
    }

    if (q.includes('customer') || q.includes('vip')) {
      const vips = customers.filter((c) => c.segment === 'VIP')
      const vipNames = vips.map((c) => `${c.name} (${formatINR(c.totalSpent)})`).join(', ')
      return `You currently have ${vips.length} VIP customer(s): ${vipNames || 'None yet'}. Total tracked customer spend is ${formatINR(customers.reduce((s, c) => s + c.totalSpent, 0))}.`
    }

    if (q.includes('category') || q.includes('inventory') || q.includes('value')) {
      const byCategory = new Map<string, number>()
      products.forEach((p) => {
        byCategory.set(
          p.category,
          (byCategory.get(p.category) ?? 0) + p.price * p.stock
        )
      })
      const breakdown = Array.from(byCategory.entries())
        .map(([cat, val]) => `${cat}: ${formatINR(val)}`)
        .join(' · ')
      return `Your total inventory valuation is ${formatINR(inventoryValue)} across ${products.length} SKUs. Breakdown: ${breakdown}.`
    }

    const teamSnippet =
      currentUser?.role === 'ADMIN'
        ? `, and ${employees.filter((e) => e.status === 'Active').length} active employees`
        : ''
    return `Snapshot for ${settings.businessName}: ${products.length} products worth ${formatINR(inventoryValue)}, ${orders.length + sales.length} transactions totaling ${formatINR(totalOrderRevenue)}, ${customers.length} customers${teamSnippet}. Try asking about restocking, revenue, or VIP customers!`
  }

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isSending) return

    const now = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })

    const userId = `user-${msgIdRef.current++}`
    const aiId = `ai-${msgIdRef.current++}`

    const userMsg: ChatMessage = {
      id: userId,
      sender: 'user',
      text: trimmed,
      timestamp: now,
    }

    const recentHistory = messages
      .filter((msg) => msg.id !== 'msg-welcome')
      .slice(-6)
      .map((msg) => ({
        role: msg.sender === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: msg.text,
      }))

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setAssistantNotice(null)
    setIsSending(true)

    try {
      const response = await askAIAssistantApi(trimmed, recentHistory)
      const assistantMsg: ChatMessage = {
        id: aiId,
        sender: 'assistant',
        text: response.reply,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        model: response.model,
        provider: response.provider,
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch (err) {
      setAssistantNotice(
        err instanceof Error
          ? `${err.message} Switched to offline workspace summary.`
          : 'AI service unavailable. Switched to offline workspace summary.'
      )
      const fallbackMsg: ChatMessage = {
        id: aiId,
        sender: 'assistant',
        text: buildReply(trimmed),
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        model: 'bizflow-deterministic-fallback',
        provider: 'local-fallback',
      }
      setMessages((prev) => [...prev, fallbackMsg])
    } finally {
      setIsSending(false)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendPrompt(input)
  }

  return (
    <section className="dashboard-grid">
      <article className="panel chat-panel">
        <div className="ai-heading">
          <div className="ai-symbol">✧</div>
          <div>
            <h3>BizFlow AI Copilot</h3>
            <p>Powered by OpenRouter with Nemotron priority &amp; Gemma fallback models</p>
          </div>
        </div>

        <div className="quick-prompts">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="prompt-chip"
              disabled={isSending}
              onClick={() => void sendPrompt(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        {assistantNotice && (
          <div className="form-notice" role="status">
            {assistantNotice}
          </div>
        )}

        <div className="chat-thread" aria-live="polite">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`chat-bubble ${msg.sender === 'user' ? 'user' : 'assistant'}`}
            >
              <p className="chat-message-text">{msg.text}</p>
              <small>
                {msg.timestamp}
                {msg.model ? ` · ${msg.model}` : ''}
              </small>
            </div>
          ))}
          {isSending && (
            <div className="chat-bubble assistant chat-bubble-thinking">
              <p>Analyzing live business data...</p>
            </div>
          )}
        </div>

        <form className="chat-input-form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="form-input"
            placeholder="Ask BizFlow AI about inventory, orders, or customers..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isSending}
          />
          <button type="submit" className="primary-btn" disabled={isSending}>
            {isSending ? 'Sending...' : 'Send →'}
          </button>
        </form>
      </article>

      <article className="panel ai-panel">
        <div className="panel-heading">
          <div>
            <h3>Live Recommendations</h3>
            <p>Actionable next steps</p>
          </div>
        </div>

        <div className="insight">
          <span className="insight-label warning-text">⚠ RESTOCK PRIORITY</span>
          <h4>{lowStock.length} low-stock SKU(s)</h4>
          <p>
            {lowStock.length > 0
              ? lowStock.map((p) => `${p.name} (${p.stock} left)`).join(', ')
              : 'All products are well stocked.'}
          </p>
          <button
            type="button"
            className="text-button insight-link"
            onClick={() => navigate('/inventory')}
          >
            Go to Inventory →
          </button>
        </div>

        <div className="insight">
          <span className="insight-label">✦ ORDER PIPELINE</span>
          <h4>{orders.filter((o) => o.status !== 'Completed').length} open orders</h4>
          <p>Review pending and processing orders to speed up fulfillment.</p>
          <button
            type="button"
            className="text-button insight-link"
            onClick={() => navigate('/orders')}
          >
            Review Orders →
          </button>
        </div>

        <div className="insight">
          <span className="insight-label">✦ REVENUE & EXPORTS</span>
          <h4>Inventory value: {formatINR(inventoryValue)}</h4>
          <p>Generate a downloadable CSV report for stakeholders.</p>
          <button
            type="button"
            className="text-button insight-link"
            onClick={() => navigate('/reports')}
          >
            Open Reports →
          </button>
        </div>
      </article>
    </section>
  )
}
