import { feature } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import type { Feature, FeatureCollection, Geometry } from 'geojson'
import type { RawWorld } from '../engine'

export interface ShapeProps {
  id: string
  name: string
  inModel: boolean
}

export type Shape = Feature<Geometry, ShapeProps>

export interface LoadedData {
  raw: RawWorld
  shapes: Shape[]
}

async function getJson<T>(name: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`)
  if (!res.ok) throw new Error(`Could not load ${name}.json (HTTP ${res.status})`)
  return (await res.json()) as T
}

export async function loadData(): Promise<LoadedData> {
  const [countries, trade, borders, blocs, world] = await Promise.all([
    getJson<RawWorld['countries']>('countries'),
    getJson<RawWorld['trade']>('trade'),
    getJson<RawWorld['borders']>('borders'),
    getJson<RawWorld['blocs']>('blocs'),
    getJson<Topology<{ countries: GeometryCollection<ShapeProps> }>>('world'),
  ])
  const fc = feature(world, world.objects.countries) as FeatureCollection<Geometry, ShapeProps>
  return { raw: { countries, trade, borders, blocs }, shapes: fc.features }
}
