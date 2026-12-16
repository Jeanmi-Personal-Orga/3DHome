import { describe, expect, it } from 'vitest'
import { gridLines } from './grid'

describe('quadrillage', () => {
  it('garde le carreau choisi quand il est lisible, avec un repère tous les mètres', () => {
    expect(gridLines(1000, 0.1)).toEqual({ minor: 1000, major: null })
    expect(gridLines(250, 0.1)).toEqual({ minor: 250, major: 1000 })
    expect(gridLines(100, 0.1)).toEqual({ minor: 100, major: 1000 })
    expect(gridLines(2000, 0.1)).toEqual({ minor: 2000, major: null })
  })
  it('s’agrandit par 10 quand les lignes seraient trop serrées à l’écran', () => {
    expect(gridLines(100, 0.05)).toEqual({ minor: 1000, major: null }) // 10 cm = 5 px → 1 m
    expect(gridLines(250, 0.02)).toEqual({ minor: 2500, major: null })
    expect(gridLines(1000, 0.005)).toEqual({ minor: 10000, major: null }) // comme avant : 10 m quand on dézoome beaucoup
  })
})
