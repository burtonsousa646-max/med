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
      ...(profile.role.code === 'platform-branch-employee' &&
        profile.branchId && { branchId: profile.branchId }),
      permissions: profile.role.permissions
        .filter(({ sectionCode }) => sectionCode === null || permissions.has(sectionCode))
        .filter(({ code }) => {
          switch (code) {
            case 'organization.register':
              return !profile.hasMembership
            case 'organization.points.manage':
              return profile.hasMembership && profile.role.code === 'partner-manager'
            case 'organization.invite':
              return profile.isFirstRepresentative
            case 'campaigns.submit':
            case 'campaigns.approve':
            case 'campaigns.launch':
              return profile.hasMembership
            default:
              return true
          }
        })
        .map(({ code }) => code)
        .sort(),
    }
  }
}
