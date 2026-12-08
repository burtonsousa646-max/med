// Один индикатор для витрины компонентов, интерактивного макета и React-приложения.
(() => {
  const tag = 'bl-offer-selections'
  if (customElements.get(tag)) return
  const plurals = new Intl.PluralRules('ru')
  const numbers = new Intl.NumberFormat('ru')

  function previewCount(id) {
    let hash = 2166136261
    for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
    return 2 + (hash >>> 0) % 247
  }

  const person = '<circle cx="10" cy="8" r="3.5"/><path d="M3 19a7 7 0 0 1 11-5.7"/>'
  const avatars = '<span class="bl-selections__people" aria-hidden="true">' +
    [false, false, true].map(plus => '<span><svg viewBox="0 0 22 22">' + person +
      (plus ? '<path d="M17 13v7m-3.5-3.5h7"/>' : '<path d="M14 13.3a7 7 0 0 1 3 5.7"/>') +
      '</svg></span>').join('') + '</span>'
  const bolt = '<svg class="bl-selections__bolt" viewBox="0 0 16 16" aria-hidden="true"><path d="m9.5 1-7 8h4.2l-.8 5.8L14 6.5H9.4L11 1z"/></svg> '

  class OfferSelections extends HTMLElement {
    static observedAttributes = ['count', 'offer-id', 'preview']
    connectedCallback() { this.render() }
    attributeChangedCallback() { if (this.isConnected) this.render() }
    render() {
      const actual = Number(this.getAttribute('count'))
      const confirmed = Number.isSafeInteger(actual) && actual > 0
      const id = this.getAttribute('offer-id')
      const sample = !confirmed && this.hasAttribute('preview') && !!id
      this.hidden = !confirmed && !sample
      if (this.hidden) { this.replaceChildren(); return }
      const count = sample ? previewCount(id) : actual
      const form = plurals.select(count)
      const sentence = document.createElement('span')
      sentence.className = 'bl-selections__copy'
      sentence.innerHTML = bolt
      sentence.append('Это предложение уже ' + (form === 'one' ? 'выбрал' : 'выбрали') + ' ')
      const amount = document.createElement('strong')
      amount.textContent = numbers.format(count) + ' ' + (form === 'few' ? 'человека' : 'человек')
      sentence.append(amount)
      if (sample) {
        const label = document.createElement('small')
        label.textContent = 'Демоданные'
        sentence.append(label)
      }
      this.innerHTML = avatars
      this.append(sentence)
    }
  }

  customElements.define(tag, OfferSelections)
})()
