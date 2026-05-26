import * as React from "react"
import * as SelectPrimitive from "@radix-ui/react-select"
import { Check, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

interface PremiumSelectProps {
  value?: string
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void
  disabled?: boolean
  className?: string
  size?: 'default' | 'sm' | 'pill'
  placeholder?: string
  children?: React.ReactNode
  title?: string
}

export const PremiumSelect = React.forwardRef<HTMLButtonElement, PremiumSelectProps>(({
  value,
  onChange,
  disabled,
  className,
  size = 'default',
  placeholder,
  children,
  title,
}, ref) => {
  // Parse children (options)
  const options = React.useMemo(() => {
    const list: Array<{ value: string; label: string; disabled?: boolean }> = []
    React.Children.forEach(children, (c) => {
      if (React.isValidElement(c)) {
        const child = c as React.ReactElement<any>
        if (child.type === 'option') {
          list.push({
            value: String(child.props.value ?? child.props.children ?? ''),
            label: String(child.props.children ?? ''),
            disabled: child.props.disabled,
          })
        } else if (child.type === React.Fragment) {
          React.Children.forEach(child.props.children, (nc) => {
            if (React.isValidElement(nc)) {
              const nestedChild = nc as React.ReactElement<any>
              if (nestedChild.type === 'option') {
                list.push({
                  value: String(nestedChild.props.value ?? nestedChild.props.children ?? ''),
                  label: String(nestedChild.props.children ?? ''),
                  disabled: nestedChild.props.disabled,
                })
              }
            }
          })
        }
      }
    })
    return list
  }, [children])

  const mapValueToRadix = React.useCallback((val: any) => {
    if (val === undefined || val === null) return "__EMPTY_VALUE__"
    const s = String(val).trim()
    return s === "" ? "__EMPTY_VALUE__" : s
  }, [])

  const mapValueFromRadix = React.useCallback((val: string) => {
    return val === "__EMPTY_VALUE__" ? "" : val
  }, [])

  const selectedOption = React.useMemo(() => {
    return options.find((opt) => {
      return mapValueToRadix(opt.value) === mapValueToRadix(value)
    })
  }, [options, value, mapValueToRadix])

  const handleValueChange = (val: string) => {
    if (onChange) {
      // Simulate HTMLSelectElement onChange event structure
      onChange({
        target: {
          value: mapValueFromRadix(val),
          name: '',
        },
      } as unknown as React.ChangeEvent<HTMLSelectElement>)
    }
  }

  // Size styles
  let triggerClass = ""
  if (size === 'default') {
    triggerClass = "flex h-10 w-full items-center justify-between rounded-xl border border-border/40 bg-card/65 px-3.5 py-2 text-sm text-foreground/90 backdrop-blur-md transition-all hover:bg-card/90 hover:border-primary/30 focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
  } else if (size === 'sm') {
    triggerClass = "flex h-7 w-full items-center justify-between rounded-lg border border-border/40 bg-background/50 px-2 py-1 text-[11px] text-foreground/80 outline-none focus:border-primary/50 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
  } else if (size === 'pill') {
    triggerClass = "inline-flex h-6 shrink-0 items-center justify-between rounded-full border px-3 text-[10px] font-semibold tracking-wide cursor-pointer transition-all hover:brightness-105 active:scale-[0.98] focus:outline-none"
  }

  return (
    <SelectPrimitive.Root
      value={mapValueToRadix(value)}
      onValueChange={handleValueChange}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        ref={ref}
        title={title}
        className={cn(triggerClass, className)}
      >
        <SelectPrimitive.Value placeholder={placeholder || "Select..."}>
          {selectedOption ? selectedOption.label : placeholder}
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className={cn(
            "opacity-60 transition-transform duration-200",
            size === 'sm' || size === 'pill' ? "h-3.5 w-3.5 ml-1" : "h-4 w-4 ml-2"
          )} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-50 min-w-[var(--radix-select-trigger-width)] max-h-72 overflow-y-auto rounded-xl border border-border/50 bg-card/95 p-1 text-slate-800 dark:text-slate-100 shadow-soft backdrop-blur-xl animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2"
        >
          <SelectPrimitive.Viewport className="p-1 space-y-0.5">
            {options.map((opt) => {
              const isSelected = mapValueToRadix(opt.value) === mapValueToRadix(value)
              return (
                <SelectPrimitive.Item
                  key={opt.value}
                  value={mapValueToRadix(opt.value)}
                  disabled={opt.disabled}
                  className={cn(
                    "relative flex w-full cursor-default select-none items-center rounded-lg py-1.5 pl-8 pr-2 text-sm outline-none transition-colors",
                    "text-slate-650 dark:text-slate-350 focus:bg-primary/20 focus:text-slate-800 dark:focus:text-white data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
                    isSelected && "bg-primary/10 text-primary font-semibold dark:text-purple-300"
                  )}
                >
                  <span className="absolute left-2.5 flex h-3.5 w-3.5 items-center justify-center">
                    <SelectPrimitive.ItemIndicator>
                      <Check className="h-4 w-4 text-primary" />
                    </SelectPrimitive.ItemIndicator>
                  </span>
                  <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                </SelectPrimitive.Item>
              )
            })}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
})
PremiumSelect.displayName = "PremiumSelect"
