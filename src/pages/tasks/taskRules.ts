import type { Task } from '../../api/types';

/** Quem pode alterar/concluir: quem criou, o responsável ou a gestão (`tasks.manage`) — mesma regra da API. */
export function canEditTask(task: Pick<Task, 'createdById' | 'assigneeId'>, userId: string | undefined, manage: boolean) {
  return manage || (!!userId && (task.createdById === userId || task.assigneeId === userId));
}
