// Legacy collections copied verbatim from the retired Jekyll site
// (ribosei/www.ribose.com). Frontmatter is data; body text is content;
// neither is rewritten here. Glob patterns must be literals so Vite can
// inline the files at build time.
import { parse as parseYaml } from 'yaml'
import { readDocs } from './frontmatter'
export interface CollectionDoc {
  id: string
  frontmatter: Record<string, any>
  body: string
}

const awardFiles = import.meta.glob('../content/awards/*.adoc', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>
const teamFiles = import.meta.glob('../content/team/*.adoc', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>
const advisorFiles = import.meta.glob('../content/advisors/*.adoc', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>
const hofFiles = import.meta.glob('../content/hof/hall-of-fame.yaml', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>
import clientsRaw from '../../data/clients.yaml?raw'

const toDocs = (files: Record<string, string>): CollectionDoc[] =>
  readDocs(files, (key) => key.split('/').pop()!.replace(/\.(adoc|html)$/, ''))

export const awards = (): CollectionDoc[] => toDocs(awardFiles)

export interface Person {
  id: string
  fullName: string
  roleName?: string
  picture?: string
  detailLink?: string
  bodyAdoc: string
}

const toPerson = (doc: CollectionDoc): Person => ({
  id: doc.id,
  fullName: String(doc.frontmatter.full_name ?? doc.id),
  roleName: doc.frontmatter.role_name as string | undefined,
  picture: doc.frontmatter.picture as string | undefined,
  detailLink: doc.frontmatter.detail_link as string | undefined,
  bodyAdoc: doc.body,
})

// The old about page declared this order in its frontmatter
// (team_members: [ronald, wa, jeffrey]).
const TEAM_ORDER = ['ronald', 'wa', 'jeffrey']

export const team = (): Person[] =>
  toDocs(teamFiles)
    .map(toPerson)
    .sort((a, b) => TEAM_ORDER.indexOf(a.id) - TEAM_ORDER.indexOf(b.id))

export const advisors = (): Person[] => toDocs(advisorFiles).map(toPerson)

export interface HallOfFame {
  years_hofs?: { research_heading: string; hofs: string[] }[]
}

export const hallOfFame = (): HallOfFame => {
  const raw = Object.values(hofFiles)[0] ?? ''
  return (raw ? parseYaml(raw) : {}) as HallOfFame
}

export interface Client {
  id: string; group: string; logo: string; logo_dark?: string; name: string; full_name?: string; note?: string
}
export const clients = (): Client[] =>
  Object.freeze((parseYaml(clientsRaw) as { clients: Client[] }).clients)

import partnersRaw from '../../data/partners.yaml?raw'
export interface PartnerOrSupporter {
  id: string; logo?: string; logo_dark?: string; name: string; full_name?: string; url?: string
}
const partnerFile = parseYaml(partnersRaw) as {
  partners: PartnerOrSupporter[]; supporters: PartnerOrSupporter[]; nonprofits: PartnerOrSupporter[]
}
export const partners = (): PartnerOrSupporter[] => Object.freeze(partnerFile.partners)
export const supporters = (): PartnerOrSupporter[] => Object.freeze(partnerFile.supporters)
export const nonprofits = (): PartnerOrSupporter[] => Object.freeze(partnerFile.nonprofits)

import membershipsRaw from '../../data/memberships.yaml?raw'
export interface Membership { id: string; logo?: string; logo_dark?: string; name: string; full_name?: string; url: string; legacy?: boolean }
export const memberships = (): Membership[] =>
  Object.freeze((parseYaml(membershipsRaw) as { memberships: Membership[] }).memberships)

import audiencesRaw from '../../data/audiences.yaml?raw'
export interface Audience { id: string; name: string; pain: string; answer: string }
export const audiences = (): Audience[] =>
  Object.freeze((parseYaml(audiencesRaw) as { audiences: Audience[] }).audiences)
