import { useState } from "react"
import { Pencil, Plus, Trash2, Upload } from "lucide-react"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { ImportDialog } from "@/components/import-dialog"
import { PageHeader } from "@/components/page-header"
import { ActiveField, Field, FormDialog } from "@/components/form-dialog"
import { ResourceList, RowActions } from "@/components/resource-list"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useHasPermission } from "@/hooks/use-has-permissions"
import { usePagedQuery } from "@/hooks/use-paged-query"
import {
  ACTIVE_ONLY,
  ALL,
  type Subject,
  apiErrorMessage,
  fieldErrorsFrom,
  formErrorFrom,
  semesterLabel,
  useCreateSubjectMutation,
  useDeleteSubjectMutation,
  useGetProgramsQuery,
  useImportSubjectsMutation,
  useGetSubjectsQuery,
  useUpdateSubjectMutation,
} from "@/lib/api"
import { notifier } from "@/lib/utils/notifier"

export function SubjectsSection() {
  const programs = useGetProgramsQuery(ALL)
  const [importSubjects] = useImportSubjectsMutation()
  const { params, offset, setOffset, filters, setFilters } = usePagedQuery({
    search: "",
    program: "all",
    semester: "all",
    is_active: "all",
  })
  const onlyProgram =
    programs.data?.results.length === 1
      ? String(programs.data.results[0].id)
      : null
  const effectiveProgram =
    filters.program === "all" && onlyProgram ? onlyProgram : filters.program
  const { data, isLoading, isFetching, error, refetch } = useGetSubjectsQuery({
    ...params,
    ...(effectiveProgram === "all" ? {} : { program: effectiveProgram }),
  })

  const [isCreating, setIsCreating] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importProgram, setImportProgram] = useState("")
  const [editing, setEditing] = useState<Subject | null>(null)
  const [archiving, setArchiving] = useState<Subject | null>(null)
  const [
    archive,
    { isLoading: isArchiving, error: archiveError, reset: resetArchive },
  ] = useDeleteSubjectMutation()

  const canAdd = useHasPermission("add_subject")
  const canEdit = useHasPermission("edit_subject")
  const canDelete = useHasPermission("delete_subject")
  const allocationCount =
    data?.results.find((row) => row.id === archiving?.id)?.allocationCount ??
    archiving?.allocationCount ??
    0
  const archiveBlockedReason =
    allocationCount > 0
      ? `You can't delete this subject because ${allocationCount} ${allocationCount === 1 ? "class still depends" : "classes still depend"} on it. Archive ${allocationCount === 1 ? "the related class" : "these related classes"} first, or deactivate the subject to keep its existing records.`
      : archiveError && "status" in archiveError && archiveError.status === 400
        ? `You can't delete this subject. ${apiErrorMessage(archiveError)}`
        : null

  return (
    <>
      <PageHeader
        title="Subjects"
        description="The curriculum: what is taught, in which semester of which programme."
        actions={
          canAdd && canEdit ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsImporting(true)}
            >
              <Upload className="size-4" aria-hidden />
              Import
            </Button>
          ) : null
        }
      />
      <ResourceList
        rows={data?.results}
        rowKey={(row) => row.id}
        isLoading={isLoading}
        isFetching={isFetching}
        error={error}
        refetch={refetch}
        count={data?.count}
        offset={offset}
        onOffsetChange={setOffset}
        search={{
          value: filters.search,
          onChange: (value) => setFilters({ search: value }),
          placeholder: "Search by Code or Name",
        }}
        filters={
          <>
            {programs.data && programs.data.results.length > 1 && (
              <Select
                value={filters.program}
                onValueChange={(value) => setFilters({ program: value })}
              >
                <SelectTrigger className="w-44" aria-label="Filter by program">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Programs</SelectItem>
                  {programs.data?.results.map((row) => (
                    <SelectItem key={row.id} value={String(row.id)}>
                      {row.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              value={filters.semester}
              onValueChange={(value) => setFilters({ semester: value })}
            >
              <SelectTrigger className="w-40" aria-label="Filter by semester">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Semesters</SelectItem>
                {Array.from({ length: 8 }, (_, index) => index + 1).map(
                  (number) => (
                    <SelectItem key={number} value={String(number)}>
                      {semesterLabel(number)}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>

            <Select
              value={filters.is_active === "all" ? "" : filters.is_active}
              onValueChange={(value) => setFilters({ is_active: value })}
            >
              <SelectTrigger
                className="w-32"
                aria-label="Filter by status"
                clearable={filters.is_active !== "all"}
                onClear={() => setFilters({ is_active: "all" })}
              >
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="true">Active</SelectItem>
                <SelectItem value="false">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
        clearFilters={{
          visible:
            filters.program !== "all" ||
            filters.semester !== "all" ||
            filters.is_active !== "all",
          onClear: () =>
            setFilters({ program: "all", semester: "all", is_active: "all" }),
        }}
        action={
          canAdd ? (
            <Button size="sm" onClick={() => setIsCreating(true)}>
              <Plus className="size-4" aria-hidden />
              New Subject
            </Button>
          ) : null
        }
        emptyTitle="No Subjects Here"
        emptyMessage="A subject sits in one semester of one program's curriculum."
        columns={[
          {
            header: "#",
            className: "w-12 text-right tabular-nums text-muted-foreground",
            cell: (_row, rowIndex) => offset + rowIndex + 1,
          },
          {
            header: "Code",
            className: "w-28 font-mono text-xs",
            cell: (row) => row.code,
          },
          {
            header: "Name",
            cell: (row) => (
              <span className="font-medium">
                {row.name}
                {row.isElective && (
                  <Badge variant="outline" className="ml-2 text-xs">
                    Elective
                  </Badge>
                )}
              </span>
            ),
          },
          {
            header: "Program",
            className: "w-28 text-muted-foreground",
            cell: (row) => row.program.code,
          },
          {
            header: "Semester",
            className: "w-28 text-muted-foreground",
            cell: (row) => semesterLabel(row.semester),
          },
          {
            header: "Credits",
            className: "w-20 text-right tabular-nums",
            cell: (row) => row.creditHours,
          },
          {
            header: "Status",
            className: "w-24",
            cell: (row) => (
              <Badge variant={row.isActive ? "secondary" : "outline"}>
                {row.isActive ? "Active" : "Inactive"}
              </Badge>
            ),
          },
          {
            header: "",
            className: "w-24 text-right",
            cell: (row) => (
              <RowActions>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${row.name}`}
                    onClick={() => setEditing(row)}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                )}
                {canDelete && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Archive ${row.name}`}
                    onClick={() => setArchiving(row)}
                  >
                    <Trash2 className="size-4 text-destructive" aria-hidden />
                  </Button>
                )}
              </RowActions>
            ),
          },
        ]}
      />

      {isCreating && <SubjectForm onClose={() => setIsCreating(false)} />}

      <ImportDialog
        destinationKey={importProgram}
        open={isImporting}
        onOpenChange={setIsImporting}
        title="Import Subjects"
        description="Bring a program's whole curriculum in from one sheet. Nothing is written until you have seen what it would do."
        templatePath="academics-mod/subjects/import"
        templateFilename="subject-import-template.csv"
        noun={{ one: "subject", many: "subjects" }}
        ready={Boolean(importProgram)}
        preface={
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Import Into</p>
            <Select value={importProgram} onValueChange={setImportProgram}>
              <SelectTrigger
                className="w-full"
                aria-label="Program to import into"
              >
                <SelectValue placeholder="Choose a Program" />
              </SelectTrigger>
              <SelectContent>
                {programs.data?.results.map((row) => (
                  <SelectItem key={row.id} value={String(row.id)}>
                    {row.code} — {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              A code already in the same semester is updated, not duplicated.
            </p>
          </div>
        }
        onPreview={(file) =>
          importSubjects({
            file,
            program: Number(importProgram),
            commit: false,
          }).unwrap()
        }
        onCommit={(file) =>
          importSubjects({
            file,
            program: Number(importProgram),
            commit: true,
          }).unwrap()
        }
      />
      {editing && (
        <SubjectForm subject={editing} onClose={() => setEditing(null)} />
      )}

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => {
          if (!open) {
            setArchiving(null)
            resetArchive()
          }
        }}
        title={
          archiveBlockedReason
            ? `Can't Delete ${archiving?.code}`
            : `Archive ${archiving?.code}?`
        }
        description="It leaves the curriculum and frees its code for reuse. Only a subject no class is teaching can be archived — deactivate it instead to keep it off new allocations."
        blockedReason={archiveBlockedReason}
        error={archiveError}
        isPending={isArchiving}
        onConfirm={async () => {
          if (!archiving || archiveBlockedReason) return
          try {
            await archive(archiving.id).unwrap()
            notifier.success("Subject archived.")
            setArchiving(null)
          } catch {
            /* the dialog shows the refusal */
          }
        }}
      />
    </>
  )
}

function SubjectForm({
  subject,
  onClose,
}: {
  subject?: Subject
  onClose: () => void
}) {
  // The picker only shows when creating, so it never has to carry a retired
  // program forward the way the program form does for its department.
  const programs = useGetProgramsQuery(ACTIVE_ONLY)
  const [create, createState] = useCreateSubjectMutation()
  const [update, updateState] = useUpdateSubjectMutation()

  const [form, setForm] = useState({
    program: subject ? String(subject.program.id) : "",
    semester: String(subject?.semester ?? 1),
    code: subject?.code ?? "",
    name: subject?.name ?? "",
    creditHours: String(subject?.creditHours ?? 3),
    internalFullMarks: String(subject?.internalFullMarks ?? 40),
    internalPassMarks: String(subject?.internalPassMarks ?? 16),
    assessmentComponent: subject?.assessmentComponent ?? "THEORY",
    isElective: subject?.isElective ?? false,
  })
  const [isActive, setIsActive] = useState(subject?.isActive ?? true)
  const onlyProgram =
    programs.data?.results.length === 1
      ? String(programs.data.results[0].id)
      : null

  const effectiveProgram = form.program || onlyProgram || ""

  const state = subject ? updateState : createState
  const errors = fieldErrorsFrom(state.error)

  const submit = async () => {
    const body = {
      semester: Number(form.semester),
      code: form.code.trim(),
      name: form.name.trim(),
      creditHours: Number(form.creditHours),
      internalFullMarks: Number(form.internalFullMarks),
      internalPassMarks: Number(form.internalPassMarks),
      assessmentComponent: form.assessmentComponent,
      isElective: form.isElective,
    }

    try {
      if (subject) {
        await update({ id: subject.id, body: { ...body, isActive } }).unwrap()
        notifier.success("Subject updated.")
      } else {
        await create({ ...body, program: Number(effectiveProgram) }).unwrap()
        notifier.success("Subject created.")
      }
      onClose()
    } catch {
      /* the form shows the error */
    }
  }

  return (
    <FormDialog
      open
      contentClassName="sm:max-w-2xl"
      onOpenChange={(next) => !next && onClose()}
      title={subject ? "Edit Subject" : "New Subject"}
      formError={formErrorFrom(state.error)}
      isSubmitting={state.isLoading}
      canSubmit={Boolean(
        (subject || effectiveProgram) && form.code.trim() && form.name.trim()
      )}
      submitLabel={subject ? "Save Changes" : "Create"}
      onSubmit={submit}
    >
      {!subject && programs.data && programs.data.results.length > 1 && (
        <Field
          label="Program"
          error={errors.program}
          hint="Only active programs are listed."
        >
          <Select
            value={form.program}
            onValueChange={(value) => setForm({ ...form, program: value })}
          >
            <SelectTrigger>
              <SelectValue placeholder="Choose a Program" />
            </SelectTrigger>
            <SelectContent>
              {programs.data?.results.map((row) => (
                <SelectItem key={row.id} value={String(row.id)}>
                  {row.code} — {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Code" htmlFor="subject-code" error={errors.code}>
          <Input
            id="subject-code"
            value={form.code}
            onChange={(event) =>
              setForm({ ...form, code: event.target.value.toUpperCase() })
            }
            placeholder="CSC201"
          />
        </Field>

        <Field label="Semester" error={errors.semester}>
          <Select
            value={form.semester}
            onValueChange={(value) => setForm({ ...form, semester: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 8 }, (_, index) => index + 1).map(
                (number) => (
                  <SelectItem key={number} value={String(number)}>
                    {semesterLabel(number)}
                  </SelectItem>
                )
              )}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Field label="Name" htmlFor="subject-name" error={errors.name}>
        <Input
          id="subject-name"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          placeholder="Data Structures and Algorithms"
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
        <Field
          label="Credit Hours"
          htmlFor="subject-credits"
          error={errors.creditHours}
        >
          <Input
            id="subject-credits"
            type="number"
            min={0}
            value={form.creditHours}
            onChange={(event) =>
              setForm({ ...form, creditHours: event.target.value })
            }
          />
        </Field>

        <label className="flex items-center gap-2 pb-2 text-sm">
          <Checkbox
            checked={form.isElective}
            onCheckedChange={(checked) =>
              setForm({ ...form, isElective: checked === true })
            }
          />
          Elective
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Internal Full Marks"
          htmlFor="subject-internal-full"
          error={errors.internalFullMarks}
          hint="The weighted performance score is scaled to this total."
        >
          <Input
            id="subject-internal-full"
            type="number"
            min={1}
            max={1000}
            step={1}
            value={form.internalFullMarks}
            onChange={(event) =>
              setForm({ ...form, internalFullMarks: event.target.value })
            }
          />
        </Field>
        <Field
          label="Internal Pass Marks"
          htmlFor="subject-internal-pass"
          error={errors.internalPassMarks}
        >
          <Input
            id="subject-internal-pass"
            type="number"
            min={0}
            max={Number(form.internalFullMarks)}
            step={1}
            value={form.internalPassMarks}
            onChange={(event) =>
              setForm({ ...form, internalPassMarks: event.target.value })
            }
          />
        </Field>
      </div>
      <Field
        label="Internal Assessment Component"
        error={errors.assessmentComponent}
        hint="Printed as the paper label on the sheet."
      >
        <Select
          value={form.assessmentComponent}
          onValueChange={(value: typeof form.assessmentComponent) =>
            setForm({ ...form, assessmentComponent: value })
          }
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="THEORY">Theory</SelectItem>
            <SelectItem value="PRACTICAL">Practical</SelectItem>
            <SelectItem value="COMBINED">Combined</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      {subject && (
        <ActiveField
          checked={isActive}
          onChange={setIsActive}
          noun="subject"
          error={errors.isActive}
        />
      )}
    </FormDialog>
  )
}
