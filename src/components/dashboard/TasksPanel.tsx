import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import TagSelector, { CategoryManagerDialog, type Tag } from '@/components/tasks/TagSelector'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { BrushCleaning, ChevronDown, ChevronUp, ListX, MoreVertical, Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { useAuth } from '@/context/auth/AuthHook'
import type { LocalTask } from '@/db/schema.sqlite'
import { useDb } from '@/context/db/DbHook'
import { useSync } from '@/context/sync/SyncHook'
import { notifyLocalChange } from '@/context/sync/sync-bus'
import { purgeCutoff, totalPurged, type PurgeCounts } from '@/context/sync/purge'
import { useTasks } from '@/context/task/TaskHook'
import { toast } from '@/hooks/use-toast'
import { readableTextColor } from '@/lib/utils'

const TasksPanel = ({ selectedTaskId, selectTask }: { selectedTaskId: string | null; selectTask: (id: string) => void }) => {
  const { user, localUserId, status: authStatus } = useAuth();
  const { remoteChanges, setRemoteChanges, notifyRemoteChange, previewPurge, purgeDeleted } = useSync();
  const { tasks, taskTags, filteredTasks, selectedTagIds, setSelectedTagIds, addTask, updateTask, deleteTask, toggleComplete, clearCompleted, deleteAllTasks, refreshTasks, refreshTaskTags } = useTasks();
  const db = useDb();
  const [categories, setCategories] = useState<Tag[]>([])
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [modifyTaskTags, setModifyTaskTags] = useState<string[]>([])
  const [openNewTask, setOpenNewTask] = useState(false)
  const [openMenu, setOpenMenu] = useState(false)
  const [showCompleted, setShowCompleted] = useState(false)
  const [openManageCategories, setOpenManageCategories] = useState(false)
  const [openModifyTaskForm, setOpenModifyTaskForm] = useState(false)
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false)
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false)
  const [confirmClearCompletedOpen, setConfirmClearCompletedOpen] = useState(false)
  const [taskToDelete, setTaskToDelete] = useState<LocalTask | null>(null)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [openPurge, setOpenPurge] = useState(false)
  const [purgeInterval, setPurgeInterval] = useState('1')
  const [purgePreview, setPurgePreview] = useState<{ interval: string; counts: PurgeCounts } | null>(null)
  const [purging, setPurging] = useState(false)

  // A preview from another interval must never enable the confirm button.
  const purgeCounts = purgePreview?.interval === purgeInterval ? purgePreview.counts : null

  // Recalculated per render; never listened to window resizes (per-resize
  // setState re-renders jank the panel while the native layout already adapts).
  const descChars = describeChars(window.innerWidth)

  // New Task Form
  const [newTaskForm, setNewTaskForm] = useState<{
    title: string
    description: string
    n_pomodoros: number | null
  }>({
    title: '',
    description: '',
    n_pomodoros: 1,
  })

  const [modifyTaskForm, setModifyTaskForm] = useState<{
    title: string
    description: string
    n_pomodoros: number | null
    completed_pomodoros: number | null
  }>({
    title: '',
    description: '',
    n_pomodoros: 1,
    completed_pomodoros: 0,
  })

  const inputNumber = (input: HTMLInputElement) =>
    Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber

  // Empty/0/negative input falls back to 1.
  const toPomodoros = (value: number | null) =>
    value !== null && value >= 1 ? Math.floor(value) : 1

  const fetchCategories = async (): Promise<Tag[]> => {
    if (!db) return [];
    const rows = await db.select<{ id: string; name: string; color: string }[]>(
      'SELECT id, name, color FROM Category WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at',
      [localUserId],
    );
    return rows;
  }

  const loadTags = async () => {
    setCategories(await fetchCategories());
    await refreshTaskTags();
  }

  const handleCreateCategory = async (name: string, color: string) => {
    if (!db) { console.error('createCategory skipped: db unavailable'); return; }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO "Category" ("id", "name", "color", "user_id", "created_at", "updated_at", "deleted_at", "is_synced")
       VALUES ($1, $2, $3, $4, $5, $5, NULL, 0)`,
      [id, name, color, localUserId, now],
    );
    notifyLocalChange("Category");
    await loadTags();
  }

  const handleUpdateCategory = async (catId: string, name: string, color: string) => {
    if (!db) { console.error('updateCategory skipped: db unavailable'); return; }
    const now = new Date().toISOString();
    await db.execute(
      `UPDATE "Category" SET "name" = $1, "color" = $2, "updated_at" = $3, "is_synced" = 0 WHERE "id" = $4`,
      [name, color, now, catId],
    );
    notifyLocalChange("Category");
    await loadTags();
  }

  const handleDeleteCategory = async (catId: string) => {
    if (!db) { console.error('deleteCategory skipped: db unavailable'); return; }
    const now = new Date().toISOString();
    if (authStatus === "guest") {
      await db.execute(`DELETE FROM "TaskCategory" WHERE "category_id" = $1`, [catId]);
      await db.execute(`DELETE FROM "Category" WHERE "id" = $1`, [catId]);
    } else {
      await db.execute(`UPDATE "TaskCategory" SET "deleted_at" = $1, "updated_at" = $1, "is_synced" = 0 WHERE "category_id" = $2`, [now, catId]);
      await db.execute(
        `UPDATE "Category" SET "deleted_at" = $1, "updated_at" = $1, "is_synced" = 0 WHERE "id" = $2`,
        [now, catId],
      );
    }
    setSelectedTags(prev => prev.filter(id => id !== catId))
    setModifyTaskTags(prev => prev.filter(id => id !== catId))
    setSelectedTagIds(prev => prev.filter(id => id !== catId))
    notifyLocalChange("Category");
    await loadTags();
  }

  const handleAddTask = async () => {
    if (!newTaskForm.title.trim()) return;
    await addTask(
      { ...newTaskForm, n_pomodoros: toPomodoros(newTaskForm.n_pomodoros) },
      selectedTags,
    );
    setNewTaskForm({ title: '', description: '', n_pomodoros: 1 })
    setSelectedTags([])
    setOpenNewTask(false)
  }

  const handleOpenModifyTaskForm = async (task: LocalTask) => {
    const { title, description, n_pomodoros, completed_pomodoros } = task;
    setModifyTaskForm({
      title,
      description: description ?? "",
      n_pomodoros,
      completed_pomodoros,
    })
    setEditingTaskId(task.id);
    setModifyTaskTags((taskTags[task.id] ?? []).map(t => t.id));
    setOpenModifyTaskForm(true);
  }

  const handleModifyTask = async () => {
    if (!modifyTaskForm.title.trim() || !editingTaskId) return;
    const n_pomodoros = toPomodoros(modifyTaskForm.n_pomodoros);
    const completed = Math.floor(modifyTaskForm.completed_pomodoros ?? 0);
    await updateTask(editingTaskId, {
      title: modifyTaskForm.title,
      description: modifyTaskForm.description,
      n_pomodoros,
      completed_pomodoros: Math.max(0, Math.min(completed, n_pomodoros)),
    }, modifyTaskTags);
    setOpenModifyTaskForm(false);
    setEditingTaskId(null);
  }

  const handleAdjustPomodoros = (task: LocalTask, delta: number) => {
    const completed = Math.max(0, Math.min(task.n_pomodoros, task.completed_pomodoros + delta));
    updateTask(task.id, {
      title: task.title,
      description: task.description,
      n_pomodoros: task.n_pomodoros,
      completed_pomodoros: completed,
      is_completed: completed >= task.n_pomodoros ? 1 : 0,
    });
  }

  const handlePurge = async () => {
    if (!purgeCounts || totalPurged(purgeCounts) === 0) return
    setPurging(true)
    try {
      const months = purgeInterval === 'all' ? null : Number(purgeInterval)
      const counts = await purgeDeleted(purgeCutoff(months))
      toast({
        title: 'Deleted permanently',
        description: `${counts.tasks} tasks, ${counts.links} links, ${counts.sessions} focus sessions and ${counts.configs} configs removed.`,
      })
      setOpenPurge(false)
      await refreshTasks()
      await loadTags()
    } catch (err) {
      console.error('Failed to purge:', err)
      toast({
        title: 'Nothing was deleted',
        description: err instanceof Error ? err.message : 'The cleanup failed.',
      })
    } finally {
      setPurging(false)
    }
  }

  useEffect(() => {
    if (authStatus === 'loading') return;
    if (!db || !user) return;
    // Refetch on focus for categories created outside the app (MCP server).
    const loadCategories = async () => {
      await loadTags();
    };
    const onFocus = () => { void loadCategories(); };
    loadCategories();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [db, user]);

  useEffect(() => {
    const categoryRemoteChanges = remoteChanges.find(remoteChange => remoteChange.table === "Category") ?? null;
    if (categoryRemoteChanges && !categoryRemoteChanges.remoteSynced) {
      if (db) {
        const updateRemoteChanges = async () => {
          const newRemoteChanges = notifyRemoteChange("Category", true);
          setRemoteChanges([...newRemoteChanges])
          setCategories(await fetchCategories());
          await refreshTaskTags();
        }
        updateRemoteChanges();
      }
    }
  }, [remoteChanges, db, refreshTaskTags])

  useEffect(() => {
    if (!openPurge || !db || !user) return
    let cancelled = false
    const months = purgeInterval === 'all' ? null : Number(purgeInterval)
    previewPurge(purgeCutoff(months))
      .then(counts => { if (!cancelled) setPurgePreview({ interval: purgeInterval, counts }) })
      .catch(err => {
        console.error('Failed to preview the purge:', err)
        if (!cancelled) setPurgePreview(null)
      })
    return () => { cancelled = true }
  }, [openPurge, purgeInterval, previewPurge, db, user])

  const isNewTaskFormDirty =
    newTaskForm.title.trim() !== '' ||
    newTaskForm.description.trim() !== '' ||
    newTaskForm.n_pomodoros !== 1 ||
    selectedTags.length > 0

  const resetNewTaskForm = () => {
    setNewTaskForm({ title: '', description: '', n_pomodoros: 1 })
    setSelectedTags([])
  }

  const handleNewTaskOpenChange = (open: boolean) => {
    if (!open && isNewTaskFormDirty) {
      setOpenNewTask(false)
      setConfirmDiscardOpen(true)
      return
    }
    if (!open) resetNewTaskForm()
    setOpenNewTask(open)
  }

  const openCount = filteredTasks.filter(t => t.is_completed !== 1).length
  const completedCount = filteredTasks.length - openCount
  const visibleTasks = showCompleted ? filteredTasks : filteredTasks.filter(t => t.is_completed !== 1)

  return (
    <section aria-label="Tasks" className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-sm lg:absolute lg:inset-0">
      {/* Panel header */}
      <div className="flex items-center justify-between gap-2 px-6 pt-5 pb-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Tasks{openCount > 0 && <span className="ml-2 tabular-nums text-foreground">{openCount}</span>}
        </p>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => setOpenManageCategories(true)}
            title="Manage categories"
            aria-label="Manage categories"
          >
            <Tags />
          </Button>
          <Popover open={openMenu} onOpenChange={setOpenMenu}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-foreground"
                title="Task cleanup"
                aria-label="Task cleanup"
              >
                <MoreVertical />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 gap-1 p-2">
              <Button
                variant="ghost"
                size="sm"
                className="justify-start text-muted-foreground hover:text-destructive"
                disabled={tasks.every(t => t.is_completed !== 1)}
                onClick={() => { setOpenMenu(false); setConfirmClearCompletedOpen(true) }}
              >
                <Trash2 data-icon="inline-start" />
                Clear completed
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start text-muted-foreground hover:text-destructive"
                disabled={tasks.length === 0}
                onClick={() => { setOpenMenu(false); setConfirmDeleteAllOpen(true) }}
              >
                <ListX data-icon="inline-start" />
                Delete all tasks
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start text-muted-foreground hover:text-foreground"
                disabled={authStatus !== 'authenticated'}
                onClick={() => { setOpenMenu(false); setOpenPurge(true) }}
              >
                <BrushCleaning data-icon="inline-start" />
                Delete old history
              </Button>
            </PopoverContent>
          </Popover>
          <Dialog open={openNewTask} onOpenChange={handleNewTaskOpenChange}>
            <DialogTrigger asChild>
              <Button variant="secondary" size="sm" className="rounded-xl">
                <Plus data-icon="inline-start" />
                Add
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>New Task</DialogTitle>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-6 py-4">
                <div className="space-y-2">
                  <Label htmlFor="title">Title</Label>
                  <Input
                    id="title"
                    placeholder="Enter task title"
                    value={newTaskForm.title}
                    onChange={(e) =>
                      setNewTaskForm({ ...newTaskForm, title: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="description">Description (Optional)</Label>
                  <textarea
                    id="description"
                    placeholder="Enter description"
                    rows={3}
                    className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm resize-none"
                    value={newTaskForm.description}
                    onChange={(e) =>
                      setNewTaskForm({ ...newTaskForm, description: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pomodoros">Pomodoros</Label>
                  <Input
                    id="pomodoros"
                    type="number"
                    min="1"
                    value={newTaskForm.n_pomodoros ?? ''}
                    onChange={(e) =>
                      setNewTaskForm({
                        ...newTaskForm,
                        n_pomodoros: inputNumber(e.target),
                      })
                    }
                  />
                </div>
                <div className="col-span-2 space-y-2">
                  <Label htmlFor="tags">Tags</Label>
                  <TagSelector
                    id="tags"
                    tags={categories}
                    selected={selectedTags}
                    onChange={setSelectedTags}
                    onCreate={handleCreateCategory}
                    onUpdate={handleUpdateCategory}
                    onDelete={handleDeleteCategory}
                  />
                </div>
              </div>
              <Button
                variant="primary"
                onClick={handleAddTask}
                className="w-full rounded-xl"
              >
                Add task
              </Button>
            </DialogContent>
          </Dialog>

          <Dialog open={confirmDiscardOpen} onOpenChange={setConfirmDiscardOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Discard changes?</DialogTitle>
                <DialogDescription>
                  You have unsaved changes. Are you sure you want to discard them?
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    setConfirmDiscardOpen(false)
                    setOpenNewTask(true)
                  }}
                >
                  Keep editing
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    resetNewTaskForm()
                    setConfirmDiscardOpen(false)
                    setOpenNewTask(false)
                  }}
                >
                  Discard
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={confirmClearCompletedOpen} onOpenChange={setConfirmClearCompletedOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Delete completed tasks?</DialogTitle>
                <DialogDescription>
                  Every completed task will be deleted. This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setConfirmClearCompletedOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={async () => {
                    await clearCompleted()
                    setConfirmClearCompletedOpen(false)
                  }}
                >
                  Delete completed
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={confirmDeleteAllOpen} onOpenChange={setConfirmDeleteAllOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Delete all tasks?</DialogTitle>
                <DialogDescription>
                  Every task, including completed ones, will be deleted. This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setConfirmDeleteAllOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={async () => {
                    await deleteAllTasks()
                    setConfirmDeleteAllOpen(false)
                  }}
                >
                  Delete all
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={openPurge} onOpenChange={setOpenPurge}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Permanently delete history?</DialogTitle>
                <DialogDescription>
                  Deleted tasks, their tag links, matching focus sessions and deleted pomodoro settings are removed from this device and the cloud. This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-2">
                  <Label htmlFor="purge-interval">Older than</Label>
                  <Select value={purgeInterval} onValueChange={setPurgeInterval}>
                    <SelectTrigger id="purge-interval" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 month</SelectItem>
                      <SelectItem value="2">2 months</SelectItem>
                      <SelectItem value="6">6 months</SelectItem>
                      <SelectItem value="12">1 year</SelectItem>
                      <SelectItem value="all">Everything deleted</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {purgeCounts === null
                    ? 'Checking…'
                    : totalPurged(purgeCounts) === 0
                      ? 'Nothing to delete for this interval.'
                      : `${purgeCounts.tasks} tasks · ${purgeCounts.links} links · ${purgeCounts.sessions} focus sessions · ${purgeCounts.configs} configs`}
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpenPurge(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={purging || purgeCounts === null || totalPurged(purgeCounts) === 0}
                  onClick={handlePurge}
                >
                  {purging ? 'Deleting…' : 'Delete permanently'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <CategoryManagerDialog
        open={openManageCategories}
        onOpenChange={setOpenManageCategories}
        tags={categories}
        onCreate={handleCreateCategory}
        onUpdate={handleUpdateCategory}
        onDelete={handleDeleteCategory}
      />

      {/* Tag filter chips */}
      {categories.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto px-6 pt-1 pb-3">
          <button
            type="button"
            onClick={() => setSelectedTagIds([])}
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
              selectedTagIds.length === 0
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            All
          </button>
          {categories.map(tag => {
            const active = selectedTagIds.includes(tag.id)
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() =>
                  setSelectedTagIds(prev =>
                    active ? prev.filter(id => id !== tag.id) : [...prev, tag.id]
                  )
                }
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  active ? 'ring-2 ring-ring ring-offset-1 ring-offset-background' : ''
                }`}
                style={{ backgroundColor: tag.color, color: readableTextColor(tag.color) }}
              >
                {tag.name}
              </button>
            )
          })}
        </div>
      )}

      {completedCount > 0 && (
        <div className="px-6 pb-3">
          <button
            type="button"
            aria-expanded={showCompleted}
            onClick={() => setShowCompleted(v => !v)}
            className="inline-flex items-center gap-1 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {showCompleted ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            {showCompleted ? 'Hide completed' : `Show completed (${completedCount})`}
          </button>
        </div>
      )}

      <Dialog
        open={openModifyTaskForm}
        onOpenChange={(open) => {
          setOpenModifyTaskForm(open);
          if (!open) {
            setEditingTaskId(null);
            setModifyTaskTags([]);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Modify Task</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-6 py-4">
            <div className="space-y-2">
              <Label htmlFor="modify-title">Title</Label>
              <Input
                id="modify-title"
                placeholder="Enter task title"
                value={modifyTaskForm.title}
                onChange={(e) =>
                  setModifyTaskForm({ ...modifyTaskForm, title: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="modify-description">Description (Optional)</Label>
                  <textarea
                    id="modify-description"
                    placeholder="Enter description"
                    rows={3}
                    className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm resize-none"
                    value={modifyTaskForm.description}
                    onChange={(e) =>
                      setModifyTaskForm({ ...modifyTaskForm, description: e.target.value })
                    }
                  />
            </div>
            <div className="space-y-2">
              <Label htmlFor="modify-pomodoros">Pomodoros</Label>
              <Input
                id="modify-pomodoros"
                type="number"
                min="1"
                value={modifyTaskForm.n_pomodoros ?? ''}
                onChange={(e) =>
                  setModifyTaskForm({
                    ...modifyTaskForm,
                    n_pomodoros: inputNumber(e.target),
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="modify-completed-pomodoros">Completed pomodoros</Label>
              <Input
                id="modify-completed-pomodoros"
                type="number"
                min="0"
                max={toPomodoros(modifyTaskForm.n_pomodoros)}
                value={modifyTaskForm.completed_pomodoros ?? ''}
                onChange={(e) =>
                  setModifyTaskForm({
                    ...modifyTaskForm,
                    completed_pomodoros: inputNumber(e.target),
                  })
                }
              />
            </div>
            <div className="col-span-2 space-y-2">
              <Label htmlFor="modify-tags">Tags</Label>
              <TagSelector
                id="modify-tags"
                tags={categories}
                selected={modifyTaskTags}
                onChange={setModifyTaskTags}
                onCreate={handleCreateCategory}
                onUpdate={handleUpdateCategory}
                onDelete={handleDeleteCategory}
              />
            </div>
          </div>
          <Button
            variant="primary"
            onClick={handleModifyTask}
            className="w-full rounded-xl"
          >
            Save changes
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={taskToDelete !== null} onOpenChange={(open) => { if (!open) setTaskToDelete(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete task?</DialogTitle>
            <DialogDescription>
              "{taskToDelete?.title}" will be deleted. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTaskToDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (taskToDelete) await deleteTask(taskToDelete)
                setTaskToDelete(null)
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Task rows */}
      {tasks.length === 0 ? (
        <div className="mx-6 mb-6 flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border py-10 text-sm text-muted-foreground">
          <p>No tasks yet — add your first one.</p>
          <Button variant="primary" size="sm" className="rounded-xl" onClick={() => setOpenNewTask(true)}>
            <Plus data-icon="inline-start" />
            Add your first task
          </Button>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="mx-6 mb-6 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border py-10 text-sm text-muted-foreground">
          No tasks match the selected tags.
        </div>
      ) : visibleTasks.length === 0 ? (
        <div className="mx-6 mb-6 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border py-10 text-sm text-muted-foreground">
          No active tasks — all done.
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto border-t border-border">
          {visibleTasks.map(task => (
            <li
              key={task.id}
              className={`relative overflow-hidden px-6 py-3 transition-colors ${
                task.is_completed === 1
                  ? ''
                  : `hover:bg-muted/50 ${selectedTaskId === task.id ? 'bg-muted/50 ring-2 ring-ring ring-inset' : ''}`
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <Checkbox
                  checked={task.is_completed === 1}
                  onCheckedChange={() => toggleComplete(task.id)}
                  className="shrink-0"
                  aria-label={`Mark ${task.title} as completed`}
                />
                <button
                  type="button"
                  disabled={task.is_completed === 1}
                  onClick={() => selectTask(task.id)}
                  className="min-w-0 flex-1 pl-1 text-left disabled:cursor-default"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className={`truncate text-sm font-semibold ${task.is_completed === 1 ? 'text-muted-foreground line-through' : 'text-foreground'}`}>{task.title}</span>
                    {(taskTags[task.id] ?? []).map(tag => (
                      <span
                        key={tag.id}
                        className="inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-semibold"
                        style={{ backgroundColor: tag.color, color: readableTextColor(tag.color) }}
                      >
                        {tag.name}
                      </span>
                    ))}
                  </span>
                  {task.description && (
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{clampDescription(task.description, descChars)}</span>
                  )}
                </button>
                <div className="flex shrink-0 items-center gap-1.5">
                  <div className="flex items-center rounded-lg border border-border">
                    <button
                      type="button"
                      className="flex h-7 w-6 items-center justify-center hover:bg-muted"
                      onClick={(e) => { e.stopPropagation(); handleAdjustPomodoros(task, 1); }}
                      disabled={task.completed_pomodoros >= task.n_pomodoros}
                      aria-label="Increment completed pomodoros"
                    >
                      <ChevronUp className="size-3.5 text-muted-foreground" />
                    </button>
                    <span
                      className={`flex h-7 items-center px-1.5 text-xs font-medium tabular-nums ${task.completed_pomodoros >= task.n_pomodoros ? 'text-primary' : 'text-muted-foreground'}`}
                    >
                      {task.completed_pomodoros}/{task.n_pomodoros}
                    </span>
                    <button
                      type="button"
                      className="flex h-7 w-6 items-center justify-center hover:bg-muted"
                      onClick={(e) => { e.stopPropagation(); handleAdjustPomodoros(task, -1); }}
                      disabled={task.completed_pomodoros <= 0}
                      aria-label="Decrement completed pomodoros"
                    >
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    </button>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenModifyTaskForm(task);
                    }}
                    aria-label={`Edit ${task.title}`}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTaskToDelete(task);
                    }}
                    aria-label={`Delete ${task.title}`}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              {/* Pomodoro progress */}
              <div
                className="absolute bottom-0 left-0 h-[3px] rounded-r-full bg-primary transition-all"
                style={{
                  width: task.n_pomodoros > 0
                    ? `${Math.min(100, (task.completed_pomodoros / task.n_pomodoros) * 100)}%`
                    : '0%',
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function describeChars(width: number): number {
  const rowChrome = 96
  return Math.max(12, Math.floor((width - rowChrome) / 10))
}

function clampDescription(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return text.slice(0, maxChars).trimEnd() + '…'
}

export default TasksPanel
