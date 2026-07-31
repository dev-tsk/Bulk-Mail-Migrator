import { cn } from '@/lib/utils';

type StatusVariant = 
  | 'active' 
  | 'disabled' 
  | 'error' 
  | 'pending' 
  | 'running' 
  | 'paused' 
  | 'completed' 
  | 'completed_with_errors' 
  | 'failed' 
  | 'cancelled'
  | 'untested'
  | 'success'
  | 'failure'
  | 'warning'
  | 'info'
  | 'verified'
  | 'failed_verification'
  | 'in_progress'
  | 'connect'
  | 'folder_discovery'
  | 'estimate'
  | 'copy'
  | 'verify'
  | 'finalize';

const statusStyles: Record<StatusVariant, string> = {
  active: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  running: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
  completed: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  verified: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  
  paused: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  pending: 'bg-slate-500/10 text-slate-700 dark:text-slate-400 border-slate-500/20',
  warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  in_progress: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
  
  error: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
  failed: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
  failed_verification: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
  failure: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
  
  disabled: 'bg-muted text-muted-foreground border-border',
  cancelled: 'bg-muted text-muted-foreground border-border',
  untested: 'bg-muted text-muted-foreground border-border',
  
  completed_with_errors: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  info: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20',
  
  connect: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
  folder_discovery: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
  estimate: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
  copy: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
  verify: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
  finalize: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/20',
};

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const variant = status as StatusVariant;
  const style = statusStyles[variant] || statusStyles.info;
  
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-2 py-0.5 text-xs font-mono font-medium uppercase tracking-tight',
        style,
        className
      )}
      data-testid={`status-badge-${status}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}
