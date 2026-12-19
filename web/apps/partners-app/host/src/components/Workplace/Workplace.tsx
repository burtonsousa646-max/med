import { Flex } from '@carnica/layout'

import { RemoteBoundary } from '../RemoteBoundary'
import * as styles from './Workplace.css'
import { WorkplacePlaceholder } from './WorkplacePlaceholder'
import { useWorkplace } from './useWorkplace'

/** Показывает микрофронтенд текущего раздела или состояние рабочей области. */
export function Workplace() {
  const { workplaceRef, section, allowedSection, isMissingSection } = useWorkplace()

  return (
    <Flex
      tagName="main"
      direction="column"
      aria-label="Содержимое"
      tabIndex={-1}
      className={styles.workplace}
      ref={workplaceRef}
    >
      {isMissingSection && <WorkplacePlaceholder state="missing" />}
      {section && !allowedSection && <WorkplacePlaceholder state="denied" />}
      {section && allowedSection && (
        <RemoteBoundary
          key={section.id}
          load={allowedSection.load}
          loading={<WorkplacePlaceholder state="loading" />}
          renderError={(onRetry) => <WorkplacePlaceholder state="error" onRetry={onRetry} />}
        />
      )}
    </Flex>
  )
}
