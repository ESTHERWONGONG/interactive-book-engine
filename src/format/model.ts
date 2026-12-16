import { z } from 'zod'

const text = z.string().trim().min(1)
export const identifier = text
  .regex(/^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u)
  .refine((v) => !(v in Object.prototype), '保留标识符')
const slug = text.regex(/^[a-z0-9][a-z0-9-]*$/)
const value = z.union([z.number(), z.string(), z.boolean()])
const ids = z.array(identifier)
const source = z.strictObject({ label: text, url: z.url({ protocol: /^https?$/ }).optional() })
const formatVersion = z.literal('1.0')
const timestamp = z.union([text.regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/), z.iso.date()])
const features = z.enum([
  'branching',
  'variables',
  'inventory',
  'puzzles',
  'glossary',
  'characters',
  'timeline',
  'map',
  'relationships',
  'achievements',
  'endings',
  'notes',
  'audio',
  'narration',
  'illustrations',
  'explore',
])
const asset = text.regex(/^(?!.*\.\.)(?:images|assets)\/[\p{L}\p{N}_.\-/ ]+$/u)
export const theme = z.enum(['paper', 'white', 'night', 'warm'])
const variable = z.strictObject({
  label: text,
  initial: value,
  min: z.number().optional(),
  max: z.number().optional(),
  description: text.optional(),
})
const item = z.strictObject({ label: text, description: text.optional() })
const atom = z.union([
  z.strictObject({ variable: identifier, op: z.enum(['eq', 'ne', 'lt', 'lte', 'gt', 'gte']), value }),
  z.strictObject({ item: identifier }),
  z.strictObject({ visited: identifier }),
  z.strictObject({ from: identifier }),
  z.strictObject({ flag: identifier }),
])
const condition = z.union([
  atom,
  z.strictObject({ all: z.array(atom).min(1) }),
  z.strictObject({ any: z.array(atom).min(1) }),
  z.strictObject({ not: atom }),
])
const event = z.strictObject({
  once: identifier.optional(),
  when: condition.optional(),
  reason: text,
  action: z.union([
    z.strictObject({ add: identifier, by: z.number() }),
    z.strictObject({ set: identifier, to: value }),
    z.strictObject({ give: identifier }),
    z.strictObject({ take: identifier }),
    z.strictObject({ flag: identifier }),
  ]),
})
const events = z.array(event)
const choice = z.strictObject({
  text,
  to: identifier,
  when: condition.optional(),
  effects: events.optional(),
  tag: text.optional(),
})
const puzzle = z.strictObject({ prompt: text, answer: text, to: identifier, when: condition.optional() })
const end = z.strictObject({ id: identifier, title: text, epilogue: identifier.optional() })
const image = z.strictObject({
  src: asset,
  caption: text,
  credit: text.optional(),
  category: text.optional(),
})
const node = z.strictObject({
  id: identifier,
  title: text.optional(),
  chapter: identifier.optional(),
  date: text.optional(),
  time: timestamp.optional(),
  alternateDate: text.optional(),
  choices: z.array(choice).optional(),
  enter: events.optional(),
  puzzle: puzzle.optional(),
  ending: end.optional(),
  pending: text.optional(),
  images: z.array(image).optional(),
  audio: asset.optional(),
  video: asset.optional(),
  annotations: z.array(text).optional(),
  source: text.optional(),
  reference: z.boolean().optional(),
})
const entity = z.strictObject({
  id: identifier,
  type: text,
  name: text,
  aliases: z.array(text).optional(),
  description: text,
  source,
  related: ids.optional(),
  since: timestamp.optional(),
  unlock: condition.optional(),
  revisions: z
    .array(
      z.strictObject({
        since: timestamp,
        description: text,
        related: ids.optional(),
        source: source.optional(),
      }),
    )
    .optional(),
  portrait: asset.optional(),
  nodes: ids.optional(),
  position: z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]).optional(),
})
export const knowledgeSchema = z.strictObject({ formatVersion, entities: z.array(entity) })
export const manifestSchema = z.strictObject({
  formatVersion,
  id: slug,
  version: text,
  title: text,
  subtitle: text.optional(),
  author: text,
  translator: text.optional(),
  language: text,
  description: text,
  copyright: text,
  start: identifier,
  cover: asset.optional(),
  features: z.array(features),
  theme,
  style: z
    .strictObject({
      accent: text.regex(/^#[\da-fA-F]{6}$/),
      art: asset.optional(),
      caption: text.optional(),
      coverTitle: text.optional(),
      kicker: text.optional(),
      journey: text.optional(),
      compareType: text.optional(),
      routeNote: text.optional(),
      unit: text.optional(),
      guide: text.optional(),
    })
    .optional(),
  locales: z.array(slug).optional(),
  extensions: z.record(slug, z.unknown()).optional(),
  sources: z.array(source).optional(),
  legacy: z.strictObject({ key: text, variables: z.record(identifier, identifier) }).optional(),
  map: z.strictObject({ image: asset, caption: text }).optional(),
})
const renames = z.record(identifier, identifier)
const migration = z.strictObject({
  from: text,
  to: text,
  nodes: renames.optional(),
  variables: renames.optional(),
  items: renames.optional(),
  flags: renames.optional(),
  once: renames.optional(),
  achievements: renames.optional(),
  endings: renames.optional(),
  defaults: z.record(identifier, value).optional(),
  resetPosition: z.boolean().optional(),
})
export type Migration = z.infer<typeof migration>
const rules = z.strictObject({
  formatVersion,
  migrations: z.array(migration).optional(),
  variables: z.record(identifier, variable).optional(),
  items: z.record(identifier, item).optional(),
  endings: z.array(z.strictObject({ when: condition, ending: end })).optional(),
  achievements: z.array(z.strictObject({ id: identifier, title: text, when: condition })).optional(),
})
export const rulesSchema = rules
export const nodesSchema = z.strictObject({ formatVersion, nodes: z.array(node) })
export const bookSchema = z.strictObject({
  manifest: manifestSchema,
  rules,
  entities: z.array(entity),
  nodes: z.array(node.extend({ body: text })).min(1),
})
export type Book = z.infer<typeof bookSchema>
export type Manifest = Book['manifest']
export type StoryNode = Book['nodes'][number]
export type Entity = Book['entities'][number]
export type Feature = Manifest['features'][number]
export type Rule = z.infer<typeof condition>
export type Event = z.infer<typeof event>
export type Ending = z.infer<typeof end>
export type Value = z.infer<typeof value>
export type Choice = z.infer<typeof choice>
