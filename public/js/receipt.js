// Printable receipt / invoice and WhatsApp sharing.
import { L } from './i18n.js';
import { html, mount, icon, money, num, dateTime, openModal, whatsappLink, errMessage, toast } from './ui.js';

export function receiptHtml(detail, business) {
  const cur = business.currency;
  const o = detail.order;
  const store = detail.store || {};
  const salePayments = (detail.payments || []).filter((p) => p.kind === 'sale');
  const refunds = detail.refunds || [];
  return html`<div class="receipt">
    <div class="receipt-head">
      ${business.logoUrl ? html`<img src="${business.logoUrl}" alt="">` : ''}
      <h3>${business.name}</h3>
      ${store.name ? html`<p>${store.name}</p>` : ''}
      ${business.address ? html`<p>${business.address}</p>` : ''}
      ${business.phone ? html`<p>${L('Tel', 'Tél')} : ${business.phone}</p>` : ''}
    </div>
    <div class="receipt-meta">
      <span>${L('Receipt', 'Ticket')} : <strong>${o.number}</strong></span>
      <span>${dateTime(o.created_at)}</span>
      ${o.customer?.name || detail.customer?.name ? html`<span>${L('Customer', 'Client')} : ${detail.customer?.name || o.customer_name}</span>` : ''}
      ${o.cashier_name ? html`<span>${L('Served by', 'Servi par')} : ${o.cashier_name}</span>` : ''}
      <span>${t_status(o)}</span>
    </div>
    <div class="receipt-items">
      ${(detail.items || []).map((it) => html`<div class="receipt-item">
        <span>${it.name}</span><span>${money(it.total, cur)}</span>
        <span class="ri-sub">${num(it.qty)} × ${money(it.unit_price, cur)}${it.discount ? ` − ${L('discount', 'remise')} ${money(it.discount, cur)}` : ''}</span>
      </div>`)}
    </div>
    <div class="receipt-totals">
      <div><span>${L('Subtotal', 'Sous-total')}</span><span>${money(o.subtotal, cur)}</span></div>
      ${o.discount ? html`<div><span>${L('Discount', 'Remise')}</span><span>− ${money(o.discount, cur)}</span></div>` : ''}
      ${o.tax ? html`<div><span>${L('Tax', 'Taxe')} ${num(o.tax_rate, 2)}%</span><span>${money(o.tax, cur)}</span></div>` : ''}
      <div class="rt-total"><span>${L('TOTAL', 'TOTAL')}</span><span>${money(o.total, cur)}</span></div>
    </div>
    ${salePayments.length ? html`<div class="receipt-pay">
      ${salePayments.map((p) => html`<div><span>${L('Paid by', 'Payé par')} ${methodLabel(p.method)}</span><span>${money(p.amount, cur)}</span></div>`)}
      ${o.change ? html`<div><span>${L('Change', 'Monnaie')}</span><span>${money(o.change, cur)}</span></div>` : ''}
      ${o.due ? html`<div><span>${L('Balance due', 'Reste à payer')}</span><span>${money(o.due, cur)}</span></div>` : ''}
    </div>` : (o.due ? html`<div class="receipt-pay"><div><span>${L('Balance due', 'Reste à payer')}</span><span>${money(o.due, cur)}</span></div></div>` : '')}
    ${refunds.length ? html`<div class="receipt-pay">
      ${refunds.map((r) => html`<div><span>${L('Refunded', 'Remboursé')} ${dateTime(r.created_at)}</span><span>− ${money(r.amount, cur)}</span></div>`)}
    </div>` : ''}
    <div class="receipt-foot">
      ${business.receiptFooter ? html`<p>${business.receiptFooter}</p>` : ''}
      <p>${L('Thank you for your visit!', 'Merci de votre visite !')}</p>
      <p>${L('Powered by 1Flow', 'Propulsé par 1Flow')}</p>
    </div>
  </div>`;
}

function t_status(o) {
  return o.status === 'refunded' ? L('REFUNDED', 'REMBOURSÉ') : o.status === 'pending' ? L('ORDER (PENDING)', 'COMMANDE (EN ATTENTE)') : o.status === 'cancelled' ? L('CANCELLED', 'ANNULÉE') : L('PAID', 'PAYÉ');
}
import { t } from './i18n.js';
function methodLabel(m) { return t('methods', m); }

export function whatsappText(detail, business) {
  const cur = business.currency;
  const o = detail.order;
  const lines = [];
  lines.push(`${L('Hello', 'Bonjour')}${detail.customer?.name ? ` ${detail.customer.name}` : ''}, ${L('thank you for your purchase at', 'merci pour votre achat chez')} ${business.name}!`);
  lines.push('');
  lines.push(`${L('Receipt', 'Ticket')} ${o.number} — ${dateTime(o.created_at)}`);
  for (const it of detail.items || []) lines.push(`• ${it.name} × ${num(it.qty)} = ${money(it.total, cur)}`);
  if (o.discount) lines.push(`${L('Discount', 'Remise')}: − ${money(o.discount, cur)}`);
  if (o.tax) lines.push(`${L('Tax', 'Taxe')}: ${money(o.tax, cur)}`);
  lines.push(`${L('Total', 'Total')}: ${money(o.total, cur)}`);
  if (o.due) lines.push(`${L('Remaining to pay', 'Reste à payer')}: ${money(o.due, cur)}`);
  lines.push('');
  lines.push(business.receiptFooter || L('See you soon!', 'À bientôt !'));
  return lines.join('\n');
}

export function doPrint() {
  document.body.classList.add('printing');
  setTimeout(() => {
    try { window.print(); } finally {
      setTimeout(() => document.body.classList.remove('printing'), 300);
    }
  }, 40);
}

export function openReceiptModal(detail, business, { onClose } = {}) {
  const modal = openModal({
    title: `${L('Receipt', 'Ticket')} · ${detail.order.number}`,
    size: 'sm',
    content: html`<div id="print-area">${receiptHtml(detail, business)}</div>
      <div class="receipt-actions">
        <button class="btn btn-primary btn-sm" data-print>${icon('printer', 15)} ${L('Print', 'Imprimer')}</button>
        ${detail.customer?.phone ? html`<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${whatsappLink(detail.customer.phone, whatsappText(detail, business))}">${icon('whatsapp', 15)} ${L('Send on WhatsApp', 'Envoyer sur WhatsApp')}</a>` : ''}
        <button class="btn btn-ghost btn-sm" data-modal-close>${L('Close', 'Fermer')}</button>
      </div>`,
    onClose
  });
  modal.el.querySelector('[data-print]')?.addEventListener('click', doPrint);
  return modal;
}

export { mount, toast, errMessage };
