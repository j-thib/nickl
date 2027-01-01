import {
  CalendarIcon,
  ChartIcon,
  ClockIcon,
  ReceiptIcon,
  SwapIcon,
} from './Icon'

export type TabKey = 
  | 'expenses'
  | 'calendar'
  | 'categories'
  | 'settle'
  | 'activity'

/** The group views, shared by the bottom nav and the desktop sidebar. */
export const TABS: {
  key: TabKey
  label: string
  Icon: (p: { size?: number; strokeWidth?: number }) => React.JSX.Element
}[] = [
  { key: 'expenses', label: 'Expenses', Icon: ReceiptIcon },
  { key: 'calendar', label: 'Calendar', Icon: CalendarIcon },
  { key: 'categories', label: 'Categories', Icon: ChartIcon },
  { key: 'settle', label: 'Settle', Icon: SwapIcon },
  { key: 'activity', label: 'Activity', Icon: ClockIcon },
]
