import { create } from 'zustand';

export type ModalType = 'alert' | 'confirm';

export interface ModalData {
  message: string;
  type: ModalType;
  /** Label for the button that carries on — "OK" when not given. Use a verb
   *  that says where it leads ("Start playing") so the dialog is never a
   *  dead end for someone who reads only the buttons. */
  okLabel?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
}

interface UIState {
  modal: ModalData | null;
  showAlert: (message: string, okLabel?: string) => void;
  showConfirm: (message: string, onConfirm: () => void, onCancel?: () => void) => void;
  closeModal: () => void;
}

export const useUIState = create<UIState>((set) => ({
  modal: null,
  showAlert: (message, okLabel) => set({ modal: { message, type: 'alert', okLabel } }),
  showConfirm: (message, onConfirm, onCancel) => set({ modal: { message, type: 'confirm', onConfirm, onCancel } }),
  closeModal: () => set({ modal: null }),
}));
