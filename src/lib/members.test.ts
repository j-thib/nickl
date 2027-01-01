import { describe, expect, it } from 'vitest'
import { toMember } from './members'

const row = {
  id: 'm1',
  group_id: 'g1',
  user_id: 'u1' as string | null,
  display_name: 'Sam',
  joined_at: '2026-01-02T00:00:00Z',
  split_percentage: null,
}

describe('toMember', () => {
  it('keeps an account holder keyed by their account id', () => {
    expect(toMember(row)).toEqual({ ...row, is_placeholder: false })
  })

  it('keys a placeholder by its own row id', () => {
    expect(toMember({ ...row, user_id: null })).toEqual({
      ...row,
      user_id: 'm1',
      is_placeholder: true,
    })
  })
})
