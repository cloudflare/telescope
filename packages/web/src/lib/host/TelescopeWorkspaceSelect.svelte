<script lang="ts">
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import type { TelescopeWorkspace } from './telescope-workspace.ts';

  let { workspaces, workspace, onchange, disabled = false, hint }: {
    workspaces: TelescopeWorkspace[];
    workspace?: string;
    onchange: (workspace: string | undefined) => void;
    disabled?: boolean;
    hint?: string;
  } = $props();
  const options = $derived([{ value: 'personal', label: 'Personal' }, ...workspaces.map(({ id, name }) => ({ value: id, label: name }))]);
</script>

<SelectField hintDisplay="tooltip" label="Workspace" value={workspace ?? 'personal'} {options} {disabled} {hint}
  onchange={value => onchange(value === 'personal' ? undefined : value)}/>
