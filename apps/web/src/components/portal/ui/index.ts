// Barrel for the Beneficiary Portal v2 UI kit. One file per primitive; import
// from here (`@/components/portal/ui`) across portal screens.

// Icon
export { Icon, type IconName, type IconProps } from './Icon';

// Buttons & chips
export { Button, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button';
export { IconButton, type IconButtonProps } from './IconButton';
export { Badge, type BadgeProps, type BadgeVariant } from './Badge';
export { Avatar, type AvatarProps } from './Avatar';

// Surfaces
export { Card, type CardProps } from './Card';
export { Banner, type BannerProps, type BannerVariant } from './Banner';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { Placeholder, type PlaceholderProps } from './Placeholder';

// Form controls
export { Field, type FieldProps } from './Field';
export { Input, type InputProps } from './Input';
export { PasswordInput, type PasswordInputProps } from './PasswordInput';
export { Textarea, type TextareaProps } from './Textarea';
export { Select, type SelectProps } from './Select';
export { Checkbox, type CheckboxProps } from './Checkbox';
export { Switch, type SwitchProps } from './Switch';
export { PwMeter, pwStrength, type PwMeterProps } from './PwMeter';

// Navigation / selection
export { Tabs, type TabsProps, type TabItem } from './Tabs';
export { Segmented, type SegmentedProps, type SegmentedOption } from './Segmented';

// Feedback
export { Progress, type ProgressProps } from './Progress';
export { Skeleton, type SkeletonProps } from './Skeleton';

// Overlays
export { Modal, type ModalProps } from './Modal';
export { Drawer, type DrawerProps } from './Drawer';
export { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
export { Dropdown, MenuItem, MenuSeparator, type DropdownProps, type MenuItemProps } from './Menu';
export {
  ToastProvider,
  useToast,
  type ToastApi,
  type ToastType,
} from './Toast';
export { useFocusTrap } from './useFocusTrap';

// Typography
export {
  PageTitle,
  SectionTitle,
  CardTitle,
  Muted,
  Secondary,
  Small,
  XSmall,
  Mono,
} from './Typography';

// Layout
export {
  Wrap,
  Stack,
  Row,
  Grid,
  PageHead,
  Breadcrumb,
  type BreadcrumbItem,
} from './Layout';
