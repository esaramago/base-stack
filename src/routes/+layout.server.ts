import type { LayoutServerLoad } from './$types'
import type { User } from '@/types/user'

export const load: LayoutServerLoad = async ({ locals }) => {
  return {
    user: locals.user ? (structuredClone(locals.user) as User) : null
  }
}