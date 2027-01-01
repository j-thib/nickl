// Writing to the activity log. Kept apart from lib/activity.ts so that file
// stays free of the Supabase client and easy to unit-test.

import { supabase } from './supabase'
import type { ActivityAction, ActivityDetails, ActivityEntry } from './activity'
import type { Json } from './database.types'

/**
 * Adds an entry to a group's activity log and returns it, or null if it
 * couldn't be written. Best effort by design: the change it describes has
 * already been saved, so a failure is reported to the console and never
 * surfaces as an error on the change itself.
 */
export async function writeActivity(
  groupId: string,
  actorId: string,
  action: ActivityAction,
  entityId: string,
  details: ActivityDetails,
): Promise<ActivityEntry | null> {
  const { data, error } = await supabase
    .from('activity_log')
    .insert({
      group_id: groupId,
      actor_id: actorId,
      action,
      entity_id: entityId,
      details: details as unknown as Json,
    })
    .select()
    .single()
  if (error || !data) {
    console.warn('Could not write to the activity log', error)
    return null
  }
  return data as unknown as ActivityEntry
}
