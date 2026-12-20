import { z } from 'zod'
import { identifier, type Manifest, type Book } from './model.ts'

const label = z.string().trim().min(1)
const relation = z.strictObject({
  left: identifier,
  right: identifier,
  kind: label,
  note: label,
  node: identifier,
  since: z.union([z.iso.date(), z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/)]),
})
export const readingSchema = z.strictObject({
  relations: z.array(relation).optional(),
  tour: z
    .strictObject({
      title: label,
      acts: z
        .array(
          z.strictObject({
            title: label,
            nodes: z.array(identifier).min(1),
            pace: z.enum(['measured', 'urgent', 'quiet']).optional(),
            sound: z
              .string()
              .regex(/^assets\/[a-z0-9_-]+\.(wav|mp3|ogg)$/)
              .optional(),
          }),
        )
        .min(1),
    })
    .optional(),
})
export type Reading = z.infer<typeof readingSchema>
export type Relation = z.infer<typeof relation>
export type Tour = NonNullable<Reading['tour']>
export function reading(m: Manifest) {
  // Manifests on the shelf and in the book are checked at their respective boundaries.
  return m.extensions?.reading as Reading | undefined
}
export function checkReading(book: Book, graph: Map<string, string[]>) {
  const x = reading(book.manifest)
  if (x === undefined) return []
  const result = readingSchema.safeParse(x)
  if (!result.success) return ['导读格式错误 ' + result.error.message]
  const errors: string[] = []
  const entities = new Set(book.entities.map((e) => e.id))
  for (const r of x.relations ?? []) {
    if (r.left === r.right || !entities.has(r.left) || !entities.has(r.right) || !graph.has(r.node))
      errors.push('关系来源或对象无效 ' + r.left + ' / ' + r.right)
  }
  if (x.tour) {
    const sequence = x.tour.acts.flatMap((a) => a.nodes)
    if (new Set(sequence).size !== sequence.length) errors.push('导读章节不能重复')
    if (sequence[0] !== book.manifest.start) errors.push('导读起点不匹配')
    for (let i = 1; i < sequence.length; i++)
      if (!graph.get(sequence[i - 1])?.includes(sequence[i]))
        errors.push('导读跳转无效 ' + sequence[i - 1] + ' → ' + sequence[i])
    if (x.tour.acts.some((a) => a.sound) && !book.manifest.features.includes('audio'))
      errors.push('演出声音需要 audio')
  }
  return errors
}

export function cueFor(tour: Tour, id: string) {
  const index = tour.acts.findIndex((a) => a.nodes.includes(id))
  if (index < 0) return
  const act = tour.acts[index],
    path = tour.acts.flatMap((a) => a.nodes),
    position = path.indexOf(id)
  return { act, index, position, total: path.length, next: path[position + 1] }
}
