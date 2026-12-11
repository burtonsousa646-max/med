import { checkedId, ProfileError } from '../domain'
import type { ProfileRepository } from './profile.repository.ts'

/** Читает действующий набор прав без кеша и подстановки роли по умолчанию. */
export class GetUserAccess {
  constructor(private readonly profiles: ProfileRepository) {}

  async execute(userId: string, organizationId?: string) {
    const profile = await this.profiles.findAccess(
      checkedId(userId),
      organizationId === undefined ? undefined : checkedId(organizationId),
    )
    if (!profile) throw new ProfileError('not_found')

    const permissions = new Set(
      profile.role.permissions.flatMap(({ code, sectionCode }) =>
        sectionCode === null ? [code] : [],
      ),
    )
    return {
      roleCode: profile.role.code,
      permissions: profile.role.permissions
        .filter(({ sectionCode }) => sectionCode === null || permissions.has(sectionCode))
        .map(({ code }) => code)
        .sort(),
    }
  }
}
