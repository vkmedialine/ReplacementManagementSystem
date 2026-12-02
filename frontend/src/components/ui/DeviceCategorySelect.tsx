import React, { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../services/api';
import { Select, Input } from './Input';
import { Button } from './Button';
import { getApiErrorMessage } from '../../utils/format';
import type { DeviceCategoryOption } from '../../types';

const ADD_NEW_SENTINEL = '__ADD_NEW_CATEGORY__';

interface DeviceCategorySelectProps {
  value: string;
  onChange: (categoryCode: string) => void;
  categories: DeviceCategoryOption[];
  onCategoryAdded?: (newCategory: DeviceCategoryOption) => void;
  allowCreate?: boolean;
  required?: boolean;
  disabled?: boolean;
}

export function DeviceCategorySelect({
  value,
  onChange,
  categories,
  onCategoryAdded,
  allowCreate = true,
  required = false,
  disabled = false,
}: DeviceCategorySelectProps) {
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextVal = e.target.value;
    if (nextVal === ADD_NEW_SENTINEL) {
      setNewLabel('');
      setAdding(true);
      return;
    }
    onChange(nextVal);
  };

  const handleCreateCategory = async () => {
    const trimmed = newLabel.trim();
    if (trimmed.length < 2) {
      toast.error('Please enter at least 2 characters for the category name.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.post('/devices/categories', { label: trimmed });
      const created = res.data.data as DeviceCategoryOption;
      onCategoryAdded?.(created);
      onChange(created.value);
      setNewLabel('');
      setAdding(false);
      toast.success(`Category "${created.label}" added`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to add device category'));
    } finally {
      setSaving(false);
    }
  };

  if (adding) {
    return (
      <div className="flex items-center gap-1.5">
        <Input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              handleCreateCategory();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setAdding(false);
              setNewLabel('');
            }
          }}
          placeholder="New category name (e.g. Smart TV)"
          disabled={saving}
          autoFocus
        />
        <Button
          type="button"
          size="sm"
          variant="primary"
          onClick={handleCreateCategory}
          loading={saving}
          title="Save category"
          className="h-9 shrink-0"
        >
          {!saving && <Check className="w-4 h-4" />}
          Add
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setAdding(false);
            setNewLabel('');
          }}
          disabled={saving}
          title="Cancel"
          className="h-9 px-2.5 shrink-0"
        >
          <X className="w-4 h-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Select
        value={value}
        onChange={handleSelectChange}
        required={required}
        disabled={disabled}
      >
        {categories.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
        {allowCreate && <option value={ADD_NEW_SENTINEL}>+ Add New Category...</option>}
      </Select>
      {allowCreate && !disabled && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setNewLabel('');
            setAdding(true);
          }}
          title="Add new device category"
          className="h-9 px-2.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
}
