import { useState, useRef, useEffect, useMemo } from 'react'
import { Plus, Minus, Maximize2, Trash2, Link as LinkIcon, PlusCircle, ExternalLink, X, Sparkles, Bot } from 'lucide-react'
import { useThreadStore, type ThreadNode } from '../store/threadStore'
import { useMeetingStore } from '../store/meetingStore'
import { useMOMArchiveStore } from '../store/momArchiveStore'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'

interface Props {
  threadId: string
  onOpenMeeting: (meetingId: string) => void
  chatOpen?: boolean
  onToggleChat?: () => void
  isLightTheme?: boolean
}

export function MindmapCanvas({ threadId, onOpenMeeting, chatOpen, onToggleChat, isLightTheme = false }: Props) {
  const { threads, updateNodePosition, addNode, deleteNode, addLink, deleteLink, updateLinkLabel } = useThreadStore()
  const { meetings } = useMeetingStore()
  const moms = useMOMArchiveStore(s => s.moms)
  
  const thread = threads.find(t => t.id === threadId)
  
  const [scale, setScale] = useState(1.0)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const panStart = useRef({ x: 0, y: 0 })
  const canvasStart = useRef({ x: 0, y: 0 })
  
  // Dragging node state
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null)
  const dragStart = useRef({ x: 0, y: 0 })
  const nodeStart = useRef({ x: 0, y: 0 })
  
  // Linking mode state
  const [linkingSourceId, setLinkingSourceId] = useState<string | null>(null)
  const [deleteLinkMode, setDeleteLinkMode] = useState(false)
  
  // Modal for adding previous meetings
  const [showAddMeetingModal, setShowAddMeetingModal] = useState(false)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)

  // Label inline editing state
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null)
  const [editingLinkLabelText, setEditingLinkLabelText] = useState('')

  // Bounding container size measurements for minimap
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 })

  useEffect(() => {
    if (!containerRef.current) return
    const resizeObserver = new ResizeObserver(entries => {
      for (let entry of entries) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height
        })
      }
    })
    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])
  
  if (!thread) {
    return <div className="p-8 text-center text-muted-foreground">Thread not found.</div>
  }
  
  // Viewport Controls
  const zoomIn = () => setScale(s => Math.min(2.0, s + 0.15))
  const zoomOut = () => setScale(s => Math.max(0.3, s - 0.15))
  const resetView = () => { setScale(1.0); setPan({ x: 0, y: 0 }) }
  
  const autoLayout = () => {
    const sortedNodes = [...thread.nodes].sort((a, b) => {
      const mA = a.meetingId ? meetings.find(m => m.id === a.meetingId) : null
      const mB = b.meetingId ? meetings.find(m => m.id === b.meetingId) : null
      const timeA = mA ? (mA.startedAt ?? mA.createdAt) : 0
      const timeB = mB ? (mB.startedAt ?? mB.createdAt) : 0
      return timeA - timeB
    })
    
    sortedNodes.forEach((node, index) => {
      const newX = 50 + index * 280
      const newY = 180 + (index % 2) * 90
      updateNodePosition(threadId, node.id, newX, newY)
    })
  }
  
  // Pan logic
  const handleBgPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return // Left or middle click only
    if ((e.target as HTMLElement).closest('.node-card') || (e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input')) return
    
    setIsPanning(true)
    panStart.current = { x: e.clientX, y: e.clientY }
    canvasStart.current = { ...pan }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  
  const handleBgPointerMove = (e: React.PointerEvent) => {
    if (!isPanning) return
    const dx = e.clientX - panStart.current.x
    const dy = e.clientY - panStart.current.y
    setPan({
      x: canvasStart.current.x + dx,
      y: canvasStart.current.y + dy
    })
  }
  
  const handleBgPointerUp = (e: React.PointerEvent) => {
    if (!isPanning) return
    setIsPanning(false)
    ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
  }
  
  const handleWheel = (e: React.WheelEvent) => {
    if ((e.target as HTMLElement).closest('.scroll-area-content')) return
    const factor = e.deltaY < 0 ? 1.08 : 0.92
    setScale(s => Math.max(0.3, Math.min(2.0, s * factor)))
  }
  
  // Node Drag logic
  const handleNodePointerDown = (e: React.PointerEvent, node: ThreadNode) => {
    e.stopPropagation()
    if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('a')) return
    
    setDraggedNodeId(node.id)
    dragStart.current = { x: e.clientX, y: e.clientY }
    nodeStart.current = { x: node.x, y: node.y }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  
  const handleNodePointerMove = (e: React.PointerEvent, node: ThreadNode) => {
    if (draggedNodeId !== node.id) return
    const dx = (e.clientX - dragStart.current.x) / scale
    const dy = (e.clientY - dragStart.current.y) / scale
    updateNodePosition(threadId, node.id, Math.round(nodeStart.current.x + dx), Math.round(nodeStart.current.y + dy))
  }
  
  const handleNodePointerUp = (e: React.PointerEvent, nodeId: string) => {
    if (draggedNodeId !== nodeId) return
    setDraggedNodeId(null)
    ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
  }
  
  // Node click selection for linking
  const handleNodeClick = (nodeId: string) => {
    if (linkingSourceId) {
      if (linkingSourceId !== nodeId) {
        addLink(threadId, linkingSourceId, nodeId)
      }
      setLinkingSourceId(null)
    }
  }
  
  // Add historical meeting
  const handleAddMeetingNode = (meetingId: string, title: string) => {
    let maxX = 50
    let maxY = 150
    if (thread.nodes.length > 0) {
      thread.nodes.forEach(n => {
        if (n.x > maxX) maxX = n.x
        if (n.y > maxY) maxY = n.y
      })
    }
    
    addNode(threadId, {
      meetingId,
      label: title,
      x: maxX + 280,
      y: thread.nodes.length > 0 ? maxY : 150
    })
    setShowAddMeetingModal(false)
  }
  
  const availableMeetings = meetings.filter(m => 
    !thread.nodes.some(n => n.meetingId === m.id)
  )
  
  // Helper to get coordinates for SVG lines
  const getNodeCenter = (nodeId: string) => {
    const node = thread.nodes.find(n => n.id === nodeId)
    if (!node) return { x: 0, y: 0 }
    return { x: node.x + 110, y: node.y + 52.5 } // Cards are 220 width, 105 height
  }

  // Calculate intersection offset so directional arrows point at the card boundary
  const getOffsetPoints = (start: { x: number; y: number }, end: { x: number; y: number }) => {
    const dx = end.x - start.x
    const dy = end.y - start.y
    const distance = Math.hypot(dx, dy)
    if (distance === 0) return { start, end }

    const angle = Math.atan2(dy, dx)
    const absCos = Math.abs(Math.cos(angle))
    const absSin = Math.abs(Math.sin(angle))

    // Card dimensions: width 220px, height 105px.
    // Half width hw = 110, Half height hh = 52.5
    const hw = 110
    const hh = 52.5

    let distToEdge = hw
    if (absCos > 0 && absSin > 0) {
      distToEdge = Math.min(hw / absCos, hh / absSin)
    } else if (absCos === 0) {
      distToEdge = hh
    } else {
      distToEdge = hw
    }

    // Offset start from boundary of start node, and end by boundary + 10px buffer for arrow
    const offsetStart = {
      x: start.x + distToEdge * Math.cos(angle),
      y: start.y + distToEdge * Math.sin(angle)
    }
    const offsetEnd = {
      x: end.x - (distToEdge + 10) * Math.cos(angle),
      y: end.y - (distToEdge + 10) * Math.sin(angle)
    }

    return { start: offsetStart, end: offsetEnd }
  }

  const getNodeStatus = (meeting: typeof meetings[0] | null) => {
    if (!meeting) return 'Custom'
    const hasMOM = moms.some(record => {
      if (!record) return false
      const recordDate = record.meetingDate ? new Date(record.meetingDate).toLocaleDateString() : ''
      const meetingDate = new Date(meeting.startedAt ?? meeting.createdAt).toLocaleDateString()
      const recordTitle = (record.title || '').toLowerCase()
      const meetingTitle = (meeting.title || '').toLowerCase()
      return (recordDate && recordDate === meetingDate)
        || (recordTitle && meetingTitle && recordTitle.includes(meetingTitle))
        || (recordTitle && meetingTitle && meetingTitle.includes(recordTitle))
    })
    if (hasMOM) return 'Done'
    const isFuture = (meeting.startedAt ?? meeting.createdAt) > Date.now()
    if (isFuture) return 'Follow-up'
    return 'Pending'
  }

  // Dynamic Minimap Calculations
  const minimapWidth = 160
  const minimapHeight = 110

  const minimapData = useMemo(() => {
    if (!thread.nodes || thread.nodes.length === 0) {
      return { nodes: [], links: [], viewport: null }
    }

    let minX = Math.min(...thread.nodes.map(n => n.x))
    let maxX = Math.max(...thread.nodes.map(n => n.x + 220))
    let minY = Math.min(...thread.nodes.map(n => n.y))
    let maxY = Math.max(...thread.nodes.map(n => n.y + 105))

    const margin = 120
    minX -= margin
    maxX += margin
    minY -= margin
    maxY += margin

    const contentW = maxX - minX
    const contentH = maxY - minY

    const scaleX = minimapWidth / contentW
    const scaleY = minimapHeight / contentH
    const mapScale = Math.min(scaleX, scaleY)

    const offsetX = (minimapWidth - contentW * mapScale) / 2
    const offsetY = (minimapHeight - contentH * mapScale) / 2

    const getMiniCoords = (x: number, y: number) => {
      return {
        x: offsetX + (x - minX) * mapScale,
        y: offsetY + (y - minY) * mapScale
      }
    }

    const miniNodes = thread.nodes.map(n => {
      const pos = getMiniCoords(n.x, n.y)
      const w = 220 * mapScale
      const h = 105 * mapScale
      
      const realMeeting = n.meetingId ? meetings.find(m => m.id === n.meetingId) : null
      let color = isLightTheme ? '#94a3b8' : '#475569'
      if (realMeeting?.meetingType === 'requirement_gathering') color = '#8b5cf6'
      else if (realMeeting?.meetingType === 'sprint_review') color = '#10b981'
      else if (realMeeting?.meetingType === 'client_review') color = '#3b82f6'
      else if (realMeeting?.meetingType === 'internal_standup') color = '#f59e0b'
      
      return { id: n.id, x: pos.x, y: pos.y, w, h, color }
    })

    const miniLinks = thread.links.map(l => {
      const startNode = thread.nodes.find(n => n.id === l.source)
      const endNode = thread.nodes.find(n => n.id === l.target)
      if (!startNode || !endNode) return null

      const start = getMiniCoords(startNode.x + 110, startNode.y + 52.5)
      const end = getMiniCoords(endNode.x + 110, endNode.y + 52.5)
      return { id: l.id, x1: start.x, x2: end.x, y1: start.y, y2: end.y }
    }).filter(Boolean) as { id: string; x1: number; x2: number; y1: number; y2: number }[]

    // Current viewport calculation in canvas coordinates
    const viewLeft = -pan.x / scale
    const viewTop = -pan.y / scale
    const viewW = containerSize.width / scale
    const viewH = containerSize.height / scale

    const tl = getMiniCoords(viewLeft, viewTop)
    const br = getMiniCoords(viewLeft + viewW, viewTop + viewH)

    const vx = Math.max(0, Math.min(minimapWidth, tl.x))
    const vy = Math.max(0, Math.min(minimapHeight, tl.y))
    const vw = Math.max(8, Math.min(minimapWidth - vx, br.x - tl.x))
    const vh = Math.max(8, Math.min(minimapHeight - vy, br.y - tl.y))

    return {
      nodes: miniNodes,
      links: miniLinks,
      viewport: { x: vx, y: vy, w: vw, h: vh }
    }
  }, [thread.nodes, thread.links, pan, scale, containerSize, meetings, isLightTheme])
  
  return (
    <div 
      ref={containerRef}
      className={`relative flex-1 flex flex-col h-full overflow-hidden select-none transition-colors duration-200 ${
        isLightTheme ? 'bg-[#f8fafc]' : 'bg-[#080d16]'
      }`}
    >
      
      {/* Floating Canvas Controls & Zoom Indicator */}
      <div className={`absolute top-4 left-4 z-20 flex flex-wrap items-center gap-1.5 rounded-xl border p-1.5 backdrop-blur-md shadow-lg transition-colors duration-200 ${
        isLightTheme 
          ? 'bg-white/90 border-slate-200/80 text-slate-800' 
          : 'bg-[#0f172a]/90 border-white/10 text-white'
      }`}>
        <Button variant="ghost" size="icon-sm" onClick={zoomIn} title="Zoom In" className="h-7 w-7"><Plus className="h-3.5 w-3.5" /></Button>
        <span className={`text-[10px] font-mono select-none px-1.5 min-w-[38px] text-center font-bold ${
          isLightTheme ? 'text-slate-600' : 'text-white/60'
        }`}>
          {Math.round(scale * 100)}%
        </span>
        <Button variant="ghost" size="icon-sm" onClick={zoomOut} title="Zoom Out" className="h-7 w-7"><Minus className="h-3.5 w-3.5" /></Button>
        <Button variant="ghost" size="icon-sm" onClick={resetView} title="Reset Zoom/Pan" className="h-7 w-7"><Maximize2 className="h-3.5 w-3.5" /></Button>
        <div className={`w-px h-5 mx-1 ${isLightTheme ? 'bg-slate-200' : 'bg-white/10'}`} />
        <Button 
          variant={linkingSourceId ? 'default' : 'ghost'} 
          size="sm" 
          onClick={() => { setDeleteLinkMode(false); setLinkingSourceId(null) }}
          className={`text-xs h-7 px-2 ${linkingSourceId ? 'bg-violet-600 hover:bg-violet-700 text-white' : ''}`}
          disabled={thread.nodes.length < 2}
        >
          {linkingSourceId ? 'Click target node…' : 'Link Nodes'}
        </Button>
        <Button
          variant={deleteLinkMode ? 'destructive' : 'ghost'}
          size="sm"
          onClick={() => { setLinkingSourceId(null); setDeleteLinkMode(!deleteLinkMode) }}
          className="text-xs h-7 px-2"
          disabled={thread.links.length === 0}
        >
          {deleteLinkMode ? 'Click link to delete' : 'Delete Links'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={autoLayout}
          className="text-xs h-7 px-2"
          disabled={thread.nodes.length < 2}
          title="Auto-arrange nodes chronologically"
        >
          <Sparkles className="h-3.5 w-3.5 mr-1 text-violet-500" /> Auto Layout
        </Button>
        <div className={`w-px h-5 mx-1 ${isLightTheme ? 'bg-slate-200' : 'bg-white/10'}`} />
        <Button 
          variant="outline" 
          size="sm" 
          onClick={() => setShowAddMeetingModal(true)} 
          className={`text-xs h-7 px-2.5 transition border ${
            isLightTheme 
              ? 'bg-violet-50 border-violet-200 text-violet-700 hover:bg-violet-100' 
              : 'bg-violet-500/20 border-violet-500/30 text-white hover:bg-violet-500/30'
          }`}
        >
          <PlusCircle className="h-3.5 w-3.5 mr-1" /> Add Past Meeting
        </Button>
        {onToggleChat && (
          <Button
            size="sm"
            onClick={onToggleChat}
            className={`text-xs h-8 px-3.5 flex items-center gap-1.5 transition-all rounded-xl font-bold border shadow-sm ${
              chatOpen 
                ? 'bg-violet-600 border-violet-500 text-white shadow-violet-500/20' 
                : 'bg-gradient-to-r from-violet-600 to-indigo-600 border-transparent text-white hover:brightness-110 shadow-md'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Ask Thread AI
          </Button>
        )}
      </div>
      
      {/* Interactive Background Grid Canvas */}
      <div 
        className="flex-1 cursor-grab active:cursor-grabbing relative"
        onPointerDown={handleBgPointerDown}
        onPointerMove={handleBgPointerMove}
        onPointerUp={handleBgPointerUp}
        onWheel={handleWheel}
        style={{
          backgroundImage: isLightTheme
            ? 'radial-gradient(rgba(0, 0, 0, 0.08) 1.2px, transparent 1.2px)'
            : 'radial-gradient(rgba(255, 255, 255, 0.08) 1.2px, transparent 1.2px)',
          backgroundSize: `${32 * scale}px ${32 * scale}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`
        }}
      >
        
        {/* Absolute Scaled Board Container */}
        <div
          style={{
            position: 'absolute',
            left: `${pan.x}px`,
            top: `${pan.y}px`,
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
            width: '100%',
            height: '100%',
            pointerEvents: 'none'
          }}
        >
          {/* SVG Links Layer */}
          <svg className="absolute inset-0 w-[5000px] h-[5000px] pointer-events-auto overflow-visible">
            <defs>
              {/* Arrow markers for connection lines */}
              <marker 
                id="arrow" 
                viewBox="0 0 10 10" 
                refX="6" 
                refY="5" 
                markerWidth="6" 
                markerHeight="6" 
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill={isLightTheme ? '#7c3aed' : '#a78bfa'} />
              </marker>
              <marker 
                id="arrow-delete" 
                viewBox="0 0 10 10" 
                refX="6" 
                refY="5" 
                markerWidth="6" 
                markerHeight="6" 
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#ef4444" />
              </marker>
            </defs>
            
            {thread.links.map(link => {
              const rawStart = getNodeCenter(link.source)
              const rawEnd = getNodeCenter(link.target)
              
              // Calculate offset coordinates so that connection line terminates outside the card border
              const { start, end } = getOffsetPoints(rawStart, rawEnd)
              
              const midX = (start.x + end.x) / 2
              const midY = (start.y + end.y) / 2
              const pathD = `M ${start.x} ${start.y} Q ${midX} ${(start.y + end.y) / 2 - 15} ${end.x} ${end.y}`
              
              return (
                <g key={link.id} className="group/link">
                  {/* Invisible wide path to make hover click easy */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="15"
                    className="cursor-pointer"
                    onClick={() => {
                      if (deleteLinkMode) deleteLink(threadId, link.id)
                    }}
                  />
                  {/* Visible link line */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={deleteLinkMode ? '#ef4444' : isLightTheme ? '#7c3aed' : '#8b5cf6'}
                    strokeWidth={deleteLinkMode ? '2' : '1.5'}
                    strokeDasharray={deleteLinkMode ? '4 4' : ''}
                    opacity={deleteLinkMode ? '0.9' : '0.6'}
                    markerEnd={deleteLinkMode ? 'url(#arrow-delete)' : 'url(#arrow)'}
                    className="transition-colors group-hover/link:stroke-violet-500 group-hover/link:opacity-100"
                  />
                  
                  {/* Midpoint Editable Label Badge */}
                  {!deleteLinkMode && (
                    <foreignObject
                      x={midX - 50}
                      y={midY - 14}
                      width="100"
                      height="28"
                      className="overflow-visible select-none pointer-events-auto"
                    >
                      <div className="flex items-center justify-center h-full">
                        {editingLinkId === link.id ? (
                          <input
                            type="text"
                            value={editingLinkLabelText}
                            onChange={(e) => setEditingLinkLabelText(e.target.value)}
                            onBlur={() => {
                              updateLinkLabel(threadId, link.id, editingLinkLabelText.trim())
                              setEditingLinkId(null)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                updateLinkLabel(threadId, link.id, editingLinkLabelText.trim())
                                setEditingLinkId(null)
                              }
                              if (e.key === 'Escape') {
                                setEditingLinkId(null)
                              }
                            }}
                            className="bg-[#0f172a] border border-violet-500 text-white text-[9px] font-semibold px-2 py-0.5 rounded-md text-center focus:outline-none w-[90px] shadow-lg"
                            autoFocus
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setEditingLinkId(link.id)
                              setEditingLinkLabelText(link.label || 'Follows')
                            }}
                            className={`border px-1.5 py-0.5 rounded-md shadow-sm text-[8px] font-extrabold uppercase tracking-wider transition ${
                              isLightTheme
                                ? 'bg-white border-slate-200 text-slate-700 hover:border-violet-400 hover:text-violet-600'
                                : 'bg-[#070b14] border-violet-500/30 text-violet-300 hover:border-violet-500 hover:text-violet-200'
                            }`}
                            title="Click to rename link label"
                          >
                            {link.label || 'Follows'}
                          </button>
                        )}
                      </div>
                    </foreignObject>
                  )}
                </g>
              )
            })}
          </svg>
          
          {/* Nodes Layer */}
          <div className="absolute inset-0 pointer-events-none">
            {thread.nodes.map(node => {
              const isSelectedSource = linkingSourceId === node.id
              const realMeeting = (node.meetingId ? meetings.find(m => m.id === node.meetingId) : null) || null
              const status = getNodeStatus(realMeeting)
              
              // Border and Theme setup by Meeting Type
              const typeColors: Record<string, { dark: string; light: string; border: string }> = {
                requirement_gathering: {
                  dark: 'border-violet-500/40 bg-[#0f172a]/95 text-violet-400 shadow-[inset_0_1px_1px_rgba(139,92,246,0.15)] shadow-[0_0_10px_rgba(139,92,246,0.15)]',
                  light: 'border-violet-400 bg-white text-violet-700 shadow-sm hover:border-violet-600',
                  border: 'bg-violet-500'
                },
                sprint_review: {
                  dark: 'border-emerald-500/40 bg-[#0f172a]/95 text-emerald-400 shadow-[inset_0_1px_1px_rgba(16,185,129,0.15)] shadow-[0_0_10px_rgba(16,185,129,0.15)]',
                  light: 'border-emerald-400 bg-white text-emerald-700 shadow-sm hover:border-emerald-600',
                  border: 'bg-emerald-500'
                },
                client_review: {
                  dark: 'border-blue-500/40 bg-[#0f172a]/95 text-blue-400 shadow-[inset_0_1px_1px_rgba(59,130,246,0.15)] shadow-[0_0_10px_rgba(59,130,246,0.15)]',
                  light: 'border-blue-400 bg-white text-blue-700 shadow-sm hover:border-blue-600',
                  border: 'bg-blue-500'
                },
                internal_standup: {
                  dark: 'border-amber-500/40 bg-[#0f172a]/95 text-amber-400 shadow-[inset_0_1px_1px_rgba(245,158,11,0.15)] shadow-[0_0_10px_rgba(245,158,11,0.15)]',
                  light: 'border-amber-400 bg-white text-amber-600 shadow-sm hover:border-amber-600',
                  border: 'bg-amber-500'
                },
              }

              const defaultColors = {
                dark: 'border-white/10 bg-[#0f172a]/95 text-white/90 shadow-[0_0_8px_rgba(255,255,255,0.02)]',
                light: 'border-slate-300 bg-white text-slate-700 shadow-sm hover:border-slate-400',
                border: 'bg-slate-400'
              }

              const styleConfig = (realMeeting?.meetingType && typeColors[realMeeting.meetingType])
                ? typeColors[realMeeting.meetingType]
                : defaultColors
              const colorClass = isLightTheme ? styleConfig.light : styleConfig.dark

              // Status Badge Styles
              let statusBadgeColor = 'bg-slate-500/20 text-slate-400 border-slate-500/20'
              if (status === 'Done') statusBadgeColor = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              else if (status === 'Pending') statusBadgeColor = 'bg-amber-500/10 text-amber-400 border-amber-500/20'
              else if (status === 'Follow-up') statusBadgeColor = 'bg-violet-500/10 text-violet-400 border-violet-500/20'

              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  onPointerMove={(e) => handleNodePointerMove(e, node)}
                  onPointerUp={(e) => handleNodePointerUp(e, node.id)}
                  onClick={() => handleNodeClick(node.id)}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  style={{
                    position: 'absolute',
                    left: `${node.x}px`,
                    top: `${node.y}px`,
                    width: '220px',
                    height: '105px'
                  }}
                  className={`node-card cursor-pointer pointer-events-auto rounded-xl border p-3.5 pl-4 flex flex-col justify-between shadow-soft select-none relative transition-all duration-200 ${
                    isSelectedSource 
                      ? 'border-violet-600 bg-violet-600/15 shadow-[0_0_15px_rgba(139,92,246,0.45)]'
                      : linkingSourceId 
                        ? 'border-white/5 bg-white/2 hover:border-violet-500/30 hover:bg-violet-500/5'
                        : colorClass
                  }`}
                >
                  {/* Left accent color strip */}
                  <div className={`absolute left-0 top-0 bottom-0 w-1 rounded-l-xl ${styleConfig.border}`} />

                  {/* Node Header: Title and controls */}
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0 flex-1">
                      {/* Full wrapping title - line-clamp-2 to prevent overflow, but fully legible */}
                      <div 
                        className={`text-xs font-bold leading-snug line-clamp-2 ${
                          isLightTheme ? 'text-slate-800' : 'text-white'
                        }`} 
                        title={node.label}
                      >
                        {node.label}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-0.5 ml-1">
                      {node.meetingId && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onOpenMeeting(node.meetingId!) }}
                          title="Open meeting details"
                          className={`h-5 w-5 rounded border flex items-center justify-center transition ${
                            isLightTheme 
                              ? 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100' 
                              : 'bg-white/5 border-white/5 text-white/50 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); deleteNode(threadId, node.id) }}
                        title="Delete node"
                        className={`h-5 w-5 rounded border flex items-center justify-center transition ${
                          isLightTheme 
                            ? 'bg-red-50 border-red-200 text-red-500 hover:text-white hover:bg-red-500' 
                            : 'bg-red-500/10 border-red-500/15 text-red-400 hover:text-white hover:bg-red-500/30'
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  
                  {/* Node Footer: Date, Link controls & Status Badge */}
                  <div className="flex items-center justify-between mt-1 text-[9px] font-medium">
                    <div className={isLightTheme ? 'text-slate-500' : 'text-white/40'}>
                      {realMeeting 
                        ? new Date(realMeeting.startedAt ?? realMeeting.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })
                        : 'Custom node'
                      }
                    </div>

                    <div className="flex items-center gap-1.5">
                      {/* Dynamic Status Badge */}
                      <Badge variant="outline" className={`px-1.5 py-0 h-4 border uppercase tracking-wider text-[8px] font-bold ${statusBadgeColor}`}>
                        {status}
                      </Badge>

                      {linkingSourceId && !isSelectedSource && (
                        <Badge variant="outline" className="px-1.5 py-0 h-4 border-violet-500/50 text-[8px] text-white bg-violet-600">
                          Link Here
                        </Badge>
                      )}
                      {!linkingSourceId && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setLinkingSourceId(node.id) }}
                          title="Link relationship from this node"
                          className="flex items-center gap-0.5 text-violet-500 hover:text-violet-600 focus:outline-none"
                        >
                          <LinkIcon className="h-2.5 w-2.5" /> Link
                        </button>
                      )}
                    </div>
                  </div>
                  
                  {/* Quick summary tooltip on hover */}
                  {hoveredNodeId === node.id && realMeeting?.summary && (
                    <div className={`absolute left-[228px] top-0 z-30 w-72 rounded-xl border p-3.5 shadow-2xl backdrop-blur-md pointer-events-none animate-in fade-in slide-in-from-left-2 duration-150 ${
                      isLightTheme 
                        ? 'bg-white border-slate-200 text-slate-800' 
                        : 'bg-[#0f172a]/95 border-white/10 text-white'
                    }`}>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-violet-500 mb-2 flex items-center gap-1">
                        <Sparkles className="h-3 w-3" /> Quick Summary
                      </div>
                      {realMeeting.summary.decisions.length > 0 && (
                        <div className="mb-2">
                          <div className={`text-[9px] font-semibold uppercase ${isLightTheme ? 'text-slate-400' : 'text-white/50'}`}>Key Decision</div>
                          <p className={`text-[11px] leading-normal line-clamp-2 mt-0.5 ${isLightTheme ? 'text-slate-600' : 'text-white/80'}`}>• {realMeeting.summary.decisions[0]}</p>
                        </div>
                      )}
                      {realMeeting.summary.nextSteps.length > 0 && (
                        <div>
                          <div className={`text-[9px] font-semibold uppercase ${isLightTheme ? 'text-slate-400' : 'text-white/50'}`}>Next Step</div>
                          <p className={`text-[11px] leading-normal line-clamp-2 mt-0.5 ${isLightTheme ? 'text-slate-600' : 'text-white/80'}`}>• {realMeeting.summary.nextSteps[0]}</p>
                        </div>
                      )}
                      {!realMeeting.summary.decisions.length && !realMeeting.summary.nextSteps.length && (
                        <div className="text-[11px] text-white/40 italic">No summary points recorded.</div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          
        </div>
        
      </div>

      {/* Canvas Mini-map (Bottom-Right corner) */}
      {minimapData.viewport && (
        <div className={`absolute bottom-4 right-4 z-20 w-[180px] h-[132px] rounded-xl border p-2.5 backdrop-blur-md shadow-2xl flex flex-col gap-1 transition duration-200 ${
          isLightTheme 
            ? 'bg-white border-slate-200 text-slate-800' 
            : 'bg-[#090d16]/90 border-white/10 text-white'
        }`}>
          <div className="text-[9px] font-bold uppercase tracking-wider text-white/40 flex items-center justify-between">
            <span className={isLightTheme ? 'text-slate-400' : 'text-white/40'}>Mini-map</span>
            <span className={isLightTheme ? 'text-slate-500 font-bold' : 'text-white/60 font-bold'}>{Math.round(scale * 100)}%</span>
          </div>
          <div className={`flex-1 rounded-lg relative overflow-hidden border ${
            isLightTheme ? 'bg-slate-50 border-slate-200' : 'bg-black/40 border-white/5'
          }`}>
            <svg className="w-full h-full">
              {/* Render miniature links */}
              {minimapData.links.map(l => (
                <line 
                  key={l.id} 
                  x1={l.x1} 
                  y1={l.y1} 
                  x2={l.x2} 
                  y2={l.y2} 
                  stroke={isLightTheme ? '#cbd5e1' : '#334155'} 
                  strokeWidth="1" 
                />
              ))}

              {/* Render miniature node cards */}
              {minimapData.nodes.map(n => (
                <rect
                  key={n.id}
                  x={n.x}
                  y={n.y}
                  width={n.w}
                  height={n.h}
                  rx="1.5"
                  ry="1.5"
                  fill={n.color}
                  opacity="0.8"
                />
              ))}

              {/* Viewport tracking frame */}
              <rect
                x={minimapData.viewport.x}
                y={minimapData.viewport.y}
                width={minimapData.viewport.w}
                height={minimapData.viewport.h}
                fill="rgba(139, 92, 246, 0.08)"
                stroke={isLightTheme ? '#7c3aed' : '#a78bfa'}
                strokeWidth="1"
                className="pointer-events-none"
              />
            </svg>
          </div>
        </div>
      )}
      
      {/* Add Past Meeting Modal Overlay */}
      {showAddMeetingModal && (
        <div className="absolute inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-5 shadow-soft-lg animate-in fade-in zoom-in-95 duration-150 ${
            isLightTheme ? 'bg-white border-slate-200' : 'bg-[#0f172a] border-white/10'
          }`}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-sm font-semibold ${isLightTheme ? 'text-slate-800' : 'text-white'}`}>Add Past Meeting Node</h3>
              <Button variant="ghost" size="icon-sm" onClick={() => setShowAddMeetingModal(false)}><X className="h-4 w-4" /></Button>
            </div>
            
            {availableMeetings.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">No unlinked past meetings available.</p>
            ) : (
              <ScrollArea className={`h-[280px] overflow-hidden border p-2 rounded-xl ${
                isLightTheme ? 'bg-slate-50 border-slate-200' : 'bg-black/20 border-white/5'
              }`}>
                <div className="space-y-1.5 pr-2 scroll-area-content">
                  {availableMeetings.map(meeting => (
                    <button
                      key={meeting.id}
                      type="button"
                      onClick={() => handleAddMeetingNode(meeting.id, meeting.title)}
                      className={`w-full text-left rounded-xl border px-3 py-2 flex flex-col gap-0.5 transition ${
                        isLightTheme 
                          ? 'bg-white border-slate-200 hover:bg-slate-100 hover:border-slate-300' 
                          : 'bg-white/2 border-white/5 hover:bg-white/5 hover:border-white/10'
                      }`}
                    >
                      <div className={`text-xs font-semibold truncate ${
                        isLightTheme ? 'text-slate-800' : 'text-white/90'
                      }`}>{meeting.title}</div>
                      <div className={`text-[10px] ${isLightTheme ? 'text-slate-500' : 'text-white/40'}`}>
                        {new Date(meeting.startedAt ?? meeting.createdAt).toLocaleString()} · {meeting.platform || 'General'}
                      </div>
                    </button>
                  ))}
                </div>
              </ScrollArea>
            )}
            
            <div className="mt-4 flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => setShowAddMeetingModal(false)}>Cancel</Button>
            </div>
          </div>
        </div>
      )}
      
    </div>
  )
}
