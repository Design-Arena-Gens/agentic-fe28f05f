'use client';

import { useMemo, useState } from 'react';
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import cn from 'classnames';
import styles from './task-matrix.module.css';

type QuadrantId =
  | 'urgent-important'
  | 'not-urgent-important'
  | 'urgent-not-important'
  | 'not-urgent-not-important';

type Task = {
  id: string;
  title: string;
  urgent: boolean;
  important: boolean;
  completed: boolean;
  quadrant: QuadrantId;
};

type QuadrantMeta = {
  id: QuadrantId;
  title: string;
  description: string;
  background: string;
  urgent: boolean;
  important: boolean;
};

const QUADRANTS: QuadrantMeta[] = [
  {
    id: 'urgent-important',
    title: 'Urgent & Important',
    description: 'High-impact, immediate focus — handle these now.',
    background: 'var(--matrix-important-urgent)',
    urgent: true,
    important: true
  },
  {
    id: 'not-urgent-important',
    title: 'Not Urgent & Important',
    description: 'Strategic priorities — schedule dedicated time.',
    background: 'var(--matrix-important-not-urgent)',
    urgent: false,
    important: true
  },
  {
    id: 'urgent-not-important',
    title: 'Urgent & Not Important',
    description: 'Quick wins or delegate — minimize distractions.',
    background: 'var(--matrix-not-important-urgent)',
    urgent: true,
    important: false
  },
  {
    id: 'not-urgent-not-important',
    title: 'Not Urgent & Not Important',
    description: 'Low leverage — defer or eliminate.',
    background: 'var(--matrix-not-important-not-urgent)',
    urgent: false,
    important: false
  }
];

const quadrantFor = (urgent: boolean, important: boolean): QuadrantId => {
  if (urgent && important) return 'urgent-important';
  if (!urgent && important) return 'not-urgent-important';
  if (urgent && !important) return 'urgent-not-important';
  return 'not-urgent-not-important';
};

const createTaskId = () => `${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`;

type DraggableTaskProps = {
  task: Task;
  onToggleComplete: (taskId: string) => void;
};

const DraggableTask = ({ task, onToggleComplete }: DraggableTaskProps) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id
  });

  const style = {
    transform: transform ? CSS.Transform.toString(transform) : undefined
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={cn(styles.taskCard, { [styles.taskCardDragging]: isDragging })}
    >
      <div className={styles.taskHeader}>
        <span
          className={cn(styles.taskTitle, {
            [styles.taskTitleCompleted]: task.completed
          })}
        >
          {task.title}
        </span>
        <label className={styles.completionIndicator}>
          <input
            type="checkbox"
            checked={task.completed}
            onChange={() => onToggleComplete(task.id)}
            aria-label="Mark task complete"
          />
          Done
        </label>
      </div>
      <div className={styles.taskBadges}>
        {task.urgent ? <span className={styles.badge}>Urgent</span> : null}
        {task.important ? <span className={styles.badge}>Important</span> : null}
        <span className={styles.badge}>
          Priority {task.urgent && task.important ? 'P0' : task.important ? 'P1' : 'P2'}
        </span>
      </div>
    </div>
  );
};

type QuadrantColumnProps = {
  quadrant: QuadrantMeta;
  tasks: Task[];
  onToggleComplete: (taskId: string) => void;
};

const QuadrantColumn = ({ quadrant, tasks, onToggleComplete }: QuadrantColumnProps) => {
  const { setNodeRef, isOver } = useDroppable({
    id: quadrant.id
  });

  return (
    <section
      ref={setNodeRef}
      style={{
        background: quadrant.background,
        outline: isOver ? '2px dashed rgba(241,245,249,0.65)' : 'none',
        outlineOffset: '-6px'
      }}
      aria-label={quadrant.title}
      className={styles.quadrant}
    >
      <header className={styles.quadrantHeader}>
        <h2 className={styles.quadrantTitle}>{quadrant.title}</h2>
        <span className={styles.quadrantMeta}>{quadrant.description}</span>
      </header>
      <div className={styles.taskList}>
        {tasks.length ? (
          tasks.map((task) => (
            <DraggableTask key={task.id} task={task} onToggleComplete={onToggleComplete} />
          ))
        ) : (
          <p className={styles.emptyState}>Drag or add tasks to prioritize.</p>
        )}
      </div>
    </section>
  );
};

type TaskMatrixProps = {
  onTaskSnapshot?: (tasks: Task[]) => void;
};

export const TaskMatrix = ({ onTaskSnapshot }: TaskMatrixProps) => {
  const [taskTitle, setTaskTitle] = useState('');
  const [isUrgent, setIsUrgent] = useState(true);
  const [isImportant, setIsImportant] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 }
    })
  );

  const tasksByQuadrant = useMemo(() => {
    return tasks.reduce<Record<QuadrantId, Task[]>>(
      (acc, task) => {
        acc[task.quadrant].push(task);
        return acc;
      },
      {
        'urgent-important': [],
        'not-urgent-important': [],
        'urgent-not-important': [],
        'not-urgent-not-important': []
      }
    );
  }, [tasks]);

  const broadcastTasks = (next: Task[]) => {
    onTaskSnapshot?.(next);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = taskTitle.trim();
    if (!trimmed) return;

    const quadrant = quadrantFor(isUrgent, isImportant);
    const nextTasks: Task[] = [
      ...tasks,
      {
        id: createTaskId(),
        title: trimmed,
        urgent: isUrgent,
        important: isImportant,
        completed: false,
        quadrant
      }
    ];
    setTasks(nextTasks);
    broadcastTasks(nextTasks);
    setTaskTitle('');
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { over, active } = event;
    if (!over || over.id === active.id) return;

    setTasks((prev) => {
      const updated = prev.map((task) => {
        if (task.id !== active.id) return task;
        const meta = QUADRANTS.find((quadrant) => quadrant.id === over.id);
        if (!meta) return task;
        return {
          ...task,
          urgent: meta.urgent,
          important: meta.important,
          quadrant: meta.id
        };
      });
      broadcastTasks(updated);
      return updated;
    });
  };

  const handleToggleComplete = (taskId: string) => {
    setTasks((prev) => {
      const updated = prev.map((task) =>
        task.id === taskId ? { ...task, completed: !task.completed } : task
      );
      broadcastTasks(updated);
      return updated;
    });
  };

  return (
    <div className={styles.matrixContainer}>
      <header className={styles.matrixHeader}>
        <h1>Eisenhower Matrix</h1>
        <p>
          Streamline decision-making with urgency and importance scoring. Drag tasks to re-prioritize
          as your day evolves.
        </p>
      </header>

      <form className={styles.taskForm} onSubmit={handleSubmit}>
        <div className={styles.taskFormRow}>
          <label htmlFor="task-input">Add a task</label>
          <input
            id="task-input"
            className={styles.taskInput}
            placeholder="Ex: Finalize launch narrative"
            value={taskTitle}
            onChange={(event) => setTaskTitle(event.target.value)}
            aria-describedby="task-input-helper"
          />
          <span id="task-input-helper" className={styles.quadrantMeta}>
            Choose urgency & importance to auto-place in the matrix.
          </span>
        </div>
        <div className={styles.toggles}>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={isUrgent}
              onChange={(event) => setIsUrgent(event.target.checked)}
            />
            Urgent
          </label>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={isImportant}
              onChange={(event) => setIsImportant(event.target.checked)}
            />
            Important
          </label>
        </div>
        <button type="submit" className={styles.submitButton}>
          Add Task
        </button>
      </form>

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className={styles.matrixGrid}>
          {QUADRANTS.map((quadrant) => (
            <QuadrantColumn
              key={quadrant.id}
              quadrant={quadrant}
              tasks={tasksByQuadrant[quadrant.id]}
              onToggleComplete={handleToggleComplete}
            />
          ))}
        </div>
      </DndContext>

      <section className={styles.matrixLegend}>
        <div className={styles.legendItem}>
          <span
            className={styles.legendSwatch}
            style={{ background: 'var(--matrix-important-urgent)' }}
          ></span>
          <span>Execute immediately — top leverage for momentum and outcomes.</span>
        </div>
        <div className={styles.legendItem}>
          <span
            className={styles.legendSwatch}
            style={{ background: 'var(--matrix-important-not-urgent)' }}
          ></span>
          <span>Schedule into focus blocks to advance goals steadily.</span>
        </div>
        <div className={styles.legendItem}>
          <span
            className={styles.legendSwatch}
            style={{ background: 'var(--matrix-not-important-urgent)' }}
          ></span>
          <span>Delegate or simplify — keep the flow unblocked.</span>
        </div>
        <div className={styles.legendItem}>
          <span
            className={styles.legendSwatch}
            style={{ background: 'var(--matrix-not-important-not-urgent)' }}
          ></span>
          <span>Defer, batch, or decline to protect focus.</span>
        </div>
      </section>
    </div>
  );
};
