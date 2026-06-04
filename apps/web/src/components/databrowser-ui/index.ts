// databrowser-ui — shared bespoke `.g-*` primitives for the DataBrowser +
// Library redesign. Primitives that already exist for the Alerts module are
// re-exported from `components/alerts`; the rest are defined here.

// Re-exported from Alerts (single source of truth)
export { Avatar, Checkbox, Icon, type IconProps, type NamedUser, Select, useToast } from './primitives';

// New shared primitives
export { Banner, type BannerProps } from './Banner';
export { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { ErrorBox, type ErrorBoxProps } from './ErrorBox';
export { IconButton, type IconButtonProps } from './IconButton';
export { Menu, type MenuItem, type MenuProps } from './Menu';
export { Modal, type ModalProps, type ModalSize } from './Modal';
export { Segment, type SegmentOption, type SegmentProps } from './Segment';
export { Skeleton, type SkeletonProps } from './Skeleton';
export { Switch, type SwitchProps } from './Switch';
export { Tag, type TagProps, type TagTone } from './Tag';

// Helpers + hooks
export { EM_DASH, safeGet } from './safeGet';
export { useClickOutside } from './useClickOutside';
