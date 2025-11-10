import styles from './page.module.css';
import { TaskMatrix } from '../components/task-matrix';
import { AIBlueprintOrganizer } from '../components/ai-blueprint-organizer';

export default function Home() {
  return (
    <main className={styles.page}>
      <section className={styles.section}>
        <TaskMatrix />
      </section>
      <section className={styles.blueprintSection}>
        <AIBlueprintOrganizer />
      </section>
    </main>
  );
}
