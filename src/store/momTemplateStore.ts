import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_MOM_TEMPLATE_ID } from '../utils/momTemplates'

interface MOMTemplateState {
  selectedTemplateId: string
  setSelectedTemplateId: (id: string) => void
}

export const useMOMTemplateStore = create<MOMTemplateState>()(
  persist(
    (set) => ({
      selectedTemplateId: DEFAULT_MOM_TEMPLATE_ID,
      setSelectedTemplateId: (id) => set({ selectedTemplateId: id }),
    }),
    { name: 'fi-mom-template' }
  )
)
