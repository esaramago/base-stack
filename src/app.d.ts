import type PocketBase from 'pocketbase'
import type { RecordModel } from 'pocketbase'
import type { User } from '@/types/user'

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			pb: PocketBase
			user: (RecordModel & User) | null
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {}
