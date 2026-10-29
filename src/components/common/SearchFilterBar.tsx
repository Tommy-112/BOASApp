import React, { useState } from 'react';
import { 
  Search, 
  SlidersHorizontal, 
  X, 
  RotateCcw,
  Check
} from 'lucide-react';

export interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export interface SearchFilterBarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  searchId?: string;
  activeFiltersCount?: number;
  onResetFilters?: () => void;
  activeFilterChips?: FilterChip[];
  children?: React.ReactNode; // The columns of filter dropdowns
  actionButton?: React.ReactNode; // Optional right-side primary action (e.g., + Add button)
  title?: string;
}

export const SearchFilterBar: React.FC<SearchFilterBarProps> = ({
  searchTerm,
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  searchId = 'main-search-input',
  activeFiltersCount = 0,
  onResetFilters,
  activeFilterChips = [],
  children,
  actionButton,
  title = 'Filter Pencarian',
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="space-y-3">
      {/* Top Search & Filter Action Row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        {/* Search Bar Input */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            id={searchId}
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-10 pr-9 py-2.5 bg-white focus:bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#3E0F8D]/20 focus:border-[#3E0F8D] transition-all shadow-xs"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-full transition-colors cursor-pointer"
              title="Hapus kata kunci"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Toggle Button */}
        {children && (
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className={`flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer shadow-xs shrink-0 ${
              isOpen || activeFiltersCount > 0
                ? 'bg-[#3E0F8D] text-white border-[#3E0F8D] hover:bg-[#340b77]'
                : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
            }`}
          >
            <SlidersHorizontal className={`w-4 h-4 ${isOpen || activeFiltersCount > 0 ? 'text-[#E4DA72]' : 'text-slate-400'}`} />
            <span>Filter</span>
            {activeFiltersCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-md text-[11px] font-bold bg-white/20 text-white">
                {activeFiltersCount}
              </span>
            )}
          </button>
        )}

        {/* Optional Action Button (e.g. + Add) */}
        {actionButton && <div className="shrink-0">{actionButton}</div>}
      </div>

      {/* Active Filter Chips (if any) */}
      {activeFilterChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-medium text-slate-400 mr-1">Filter Aktif:</span>
          {activeFilterChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium"
            >
              <span>{chip.label}</span>
              <button
                type="button"
                onClick={chip.onRemove}
                className="hover:text-rose-600 p-0.5 rounded transition-colors cursor-pointer"
                title={`Hapus filter ${chip.label}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}

          {onResetFilters && activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[11px] text-slate-500 hover:text-slate-800 font-medium ml-1 underline underline-offset-2 cursor-pointer transition-colors"
            >
              Reset Semua
            </button>
          )}
        </div>
      )}

      {/* Expandable Filter Panel */}
      {isOpen && children && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Header with Title and Close (X) Button */}
          <div className="flex items-center justify-between pb-3 border-b border-gray-100">
            <div className="flex items-center space-x-2">
              <SlidersHorizontal className="w-4 h-4 text-[#3E0F8D]" />
              <h3 className="text-sm font-extrabold text-gray-900 tracking-tight">
                {title}
              </h3>
              {activeFiltersCount > 0 && (
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] border border-purple-200">
                  {activeFiltersCount} Filter Diterapkan
                </span>
              )}
            </div>

            <div className="flex items-center space-x-3">
              {onResetFilters && activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="flex items-center space-x-1 text-xs font-bold text-gray-500 hover:text-purple-800 transition-colors cursor-pointer"
                  title="Kembalikan semua filter ke awal"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filter</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                title="Tutup panel filter"
                aria-label="Tutup filter"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Filter Columns Grid */}
          <div className="w-full max-w-full overflow-x-auto">{children}</div>
        </div>
      )}
    </div>
  );
};

export interface FilterColumnProps {
  title: string;
  children: React.ReactNode;
}

export const FilterColumn: React.FC<FilterColumnProps> = ({ title, children }) => {
  return (
    <div className="space-y-2.5">
      <h4 className="text-[11px] font-bold tracking-wider uppercase text-slate-500 pb-1.5 border-b border-slate-200">
        {title}
      </h4>
      <div className="space-y-2">{children}</div>
    </div>
  );
};

export interface FilterSelectProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: { label: string; value: string }[];
  placeholder?: string;
}

export const FilterSelect: React.FC<FilterSelectProps> = ({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
}) => {
  const isSelected = value && value !== 'ALL' && value !== '';
  return (
    <div className="space-y-1">
      {label && (
        <label className="block text-[11px] font-medium text-slate-500">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full py-2 px-2.5 bg-white border rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3E0F8D]/20 transition-all cursor-pointer ${
            isSelected
              ? 'border-[#3E0F8D] font-semibold text-[#3E0F8D] bg-purple-50/20'
              : 'border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          {placeholder && <option value="ALL">{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
