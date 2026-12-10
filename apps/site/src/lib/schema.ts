/** One question and its answer. The answer starts with the answer itself. */
export interface QA {
  q: string
  a: string
}

/** The questions on a page, as schema.org FAQPage data. */
export const faqSchema = (items: QA[]) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map((it) => ({
    '@type': 'Question',
    name: it.q,
    acceptedAnswer: { '@type': 'Answer', text: it.a },
  })),
})

/** Make Room itself, as schema.org SoftwareApplication data. It is free, so the offer says zero. */
export const appSchema = (description: string) => ({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Make Room',
  description,
  operatingSystem: 'macOS 13 or later',
  applicationCategory: 'DesignApplication',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
})
