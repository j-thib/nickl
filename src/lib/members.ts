// Group members, including "placeholders": people added by name who don't
// have an account yet. In the database a placeholder is a group_members row
// with a null user_id, and is referred to everywhere else by that row's id.

import type { GroupMember, GroupMemberRow } from './database.types'

/**
 * Turns a database row into the shape the app uses, where every member has
 * a `user_id` to be keyed by whether or not there's an account behind it.
 */
export function toMember(row: GroupMemberRow): GroupMember {
  return {
    ...row,
    user_id: row.user_id ?? row.id,
    is_placeholder: row.user_id === null,
  }
}

/** What `preview_invite` returns for a valid invite code. */
export type InvitePreview = {
  group_name: string
  already_member: boolean
  placeholders: { id: string; display_name: string }[]
}
