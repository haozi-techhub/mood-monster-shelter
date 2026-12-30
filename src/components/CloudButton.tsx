import { Button } from '@tarojs/components'
import type { ReactNode } from 'react'
type Props = { children: ReactNode; className?: string; disabled?: boolean; onClick: () => void; checked?: boolean; 'aria-label'?: string }
export function CloudButton({checked, ...props}: Props) {
  if (process.env.TARO_ENV === 'h5') {
    const style = props.className === 'primary-button' ? 'd-primary' : props.className === 'secondary-button' ? 'd-secondary' : ''
    return <button type='button' data-d-button role={checked === undefined ? undefined : 'checkbox'} aria-checked={checked} {...props} className={`${props.className || ''} ${style}`} />
  }
  return <Button {...props} />
}
