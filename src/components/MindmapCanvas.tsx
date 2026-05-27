import { useState, useRef } from 'react'
import { Plus, Minus, Maximize2, Trash2, Link as LinkIcon, PlusCircle, ExternalLink, X, Sparkles } from 'lucide-react'
import { useThreadStore, type ThreadNode } from '../store/threadStore'
import { useMeetingStore } from '../store/meetingStore'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'

interface Props {
  threadId: string
  onOpenMeeting: (meetingId: string) => void
}

export function MindmapCanvas({ threadId, onOpenMeeting }: Props) {
  const { threads, updateNodePosition, addNode, deleteNode, addLink, deleteLink } = useThreadStore()
  const { meetings } = useMeetingStore()
  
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
      const newX = 50 + index * 260
      const newY = 180 + (index % 2) * 80
      updateNodePosition(threadId, node.id, newX, newY)
    })
  }
  
  // Pan logic
  const handleBgPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return // Left or middle click only
    if ((e.target as HTMLElement).closest('.node-card') || (e.target as HTMLElement).closest('button')) return
    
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
    const factor = e.deltaY < 0 ? 1.08 : 0.92
    setScale(s => Math.max(0.3, Math.min(2.0, s * factor)))
  }
  
  // Node Drag logic
  const handleNodePointerDown = (e: React.PointerEvent, node: ThreadNode) => {
    e.stopPropagation()
    if ((e.target as HTMLElement).closest('button')) return
    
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
  
  // Node link mode selector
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
      x: maxX + 220,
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
    return { x: node.x + 100, y: node.y + 40 } // Cards are 200 width, 80 height
  }
  
  return (
    <div className="relative flex-1 flex flex-col h-full bg-[#080d16] overflow-hidden select-none">
      
      {/* Floating Canvas Controls */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-1.5 rounded-xl border border-white/8 bg-white/5 p-1.5 backdrop-blur-md">
        <Button variant="ghost" size="icon-sm" onClick={zoomIn} title="Zoom In"><Plus className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon-sm" onClick={zoomOut} title="Zoom Out"><Minus className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon-sm" onClick={resetView} title="Reset Zoom/Pan"><Maximize2 className="h-4 w-4" /></Button>
        <div className="w-px h-5 bg-white/8 mx-1" />
        <Button 
          variant={linkingSourceId ? 'default' : 'ghost'} 
          size="sm" 
          onClick={() => { setDeleteLinkMode(false); setLinkingSourceId(null) }}
          className="text-xs h-7 px-2"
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
          <Sparkles className="h-3.5 w-3.5 mr-1 text-primary" /> Auto Layout
        </Button>
        <div className="w-px h-5 bg-white/8 mx-1" />
        <Button variant="outline" size="sm" onClick={() => setShowAddMeetingModal(true)} className="text-xs h-7 px-2.5 bg-primary/20 border-primary/30 text-white hover:bg-primary/30">
          <PlusCircle className="h-3.5 w-3.5 mr-1" /> Add Past Meeting
        </Button>
      </div>
      
      {/* Interactive Background Grid Canvas */}
      <div 
        className="flex-1 cursor-grab active:cursor-grabbing relative"
        onPointerDown={handleBgPointerDown}
        onPointerMove={handleBgPointerMove}
        onPointerUp={handleBgPointerUp}
        onWheel={handleWheel}
        style={{
          backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.08) 1.2px, transparent 1.2px)',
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
              <marker id="arrow" viewBox="0 0 10 10" refX="28" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#8b5cf6" />
              </marker>
            </defs>
            
            {thread.links.map(link => {
              const start = getNodeCenter(link.source)
              const end = getNodeCenter(link.target)
              const midX = (start.x + end.x) / 2
              const pathD = `M ${start.x} ${start.y} Q ${midX} ${(start.y + end.y) / 2 - 20} ${end.x} ${end.y}`
              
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
                    stroke={deleteLinkMode ? '#ef4444' : '#8b5cf6'}
                    strokeWidth={deleteLinkMode ? '2' : '1.5'}
                    strokeDasharray={deleteLinkMode ? '4 4' : ''}
                    opacity="0.6"
                    markerEnd={deleteLinkMode ? '' : 'url(#arrow)'}
                    className="transition-colors group-hover/link:stroke-primary group-hover/link:opacity-100"
                  />
                </g>
              )
            })}
          </svg>
          
          {/* Nodes Layer */}
          <div className="absolute inset-0 pointer-events-none">
            {thread.nodes.map(node => {
              const isSelectedSource = linkingSourceId === node.id
              const realMeeting = node.meetingId ? meetings.find(m => m.id === node.meetingId) : null
              
              const typeColors: Record<string, string> = {
                requirement_gathering: 'border-violet-500/25 bg-violet-500/5 hover:border-violet-500/40 text-violet-400 shadow-[inset_0_1px_1px_rgba(139,92,246,0.15)]',
                sprint_review: 'border-emerald-500/25 bg-emerald-500/5 hover:border-emerald-500/40 text-emerald-400 shadow-[inset_0_1px_1px_rgba(16,185,129,0.15)]',
                client_review: 'border-blue-500/25 bg-blue-500/5 hover:border-blue-500/40 text-blue-400 shadow-[inset_0_1px_1px_rgba(59,130,246,0.15)]',
                internal_standup: 'border-amber-500/25 bg-amber-500/5 hover:border-amber-500/40 text-amber-400 shadow-[inset_0_1px_1px_rgba(245,158,11,0.15)]',
              }
              const colorClass = realMeeting?.meetingType ? typeColors[realMeeting.meetingType] : 'border-white/8 bg-white/5 hover:border-white/15 text-white/80'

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
                    width: '200px',
                    height: '80px'
                  }}
                  className={`node-card cursor-pointer pointer-events-auto rounded-xl border p-3 pl-4 flex flex-col justify-between shadow-soft backdrop-blur-md transition-shadow select-none relative overflow-visible ${
                    isSelectedSource 
                      ? 'border-primary bg-primary/20 shadow-[0_0_12px_rgba(139,92,246,0.4)]'
                      : linkingSourceId 
                        ? 'border-white/5 bg-white/2 hover:border-primary/40 hover:bg-primary/5'
                        : colorClass
                  }`}
                >
                  {realMeeting?.meetingType && (
                    <div className={`absolute left-0 top-0 bottom-0 w-1 rounded-l-xl ${
                      realMeeting.meetingType === 'requirement_gathering' ? 'bg-violet-500' :
                      realMeeting.meetingType === 'sprint_review' ? 'bg-emerald-500' :
                      realMeeting.meetingType === 'client_review' ? 'bg-blue-500' :
                      realMeeting.meetingType === 'internal_standup' ? 'bg-amber-500' : 'bg-white/20'
                    }`} />
                  )}
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white/90 truncate leading-tight" title={node.label}>
                        {node.label}
                      </div>
                      {realMeeting?.meetingType && (
                        <div className="text-[10px] text-primary-foreground/75 mt-0.5 font-medium uppercase tracking-[0.06em]">
                          {realMeeting.meetingType.replace('_', ' ')}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-0.5">
                      {node.meetingId && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onOpenMeeting(node.meetingId!) }}
                          title="Open meeting details"
                          className="h-5 w-5 rounded bg-white/5 border border-white/5 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); deleteNode(threadId, node.id) }}
                        title="Delete node"
                        className="h-5 w-5 rounded bg-red-500/10 border border-red-500/15 flex items-center justify-center text-red-400 hover:text-white hover:bg-red-500/30"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between mt-1 text-[9px] text-white/40">
                    <div>
                      {realMeeting 
                        ? new Date(realMeeting.startedAt ?? realMeeting.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })
                        : 'Custom node'
                      }
                    </div>
                    {linkingSourceId && !isSelectedSource && (
                      <Badge variant="outline" className="px-1 py-0 h-4 border-primary/40 text-[8px] text-primary-foreground bg-primary/10">
                        Link Here
                      </Badge>
                    )}
                    {!linkingSourceId && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setLinkingSourceId(node.id) }}
                        title="Link relationship from this node"
                        className="flex items-center gap-0.5 text-primary hover:text-primary-foreground focus:outline-none"
                      >
                        <LinkIcon className="h-2.5 w-2.5" /> Link
                      </button>
                    )}
                  </div>
                  
                  {hoveredNodeId === node.id && realMeeting?.summary && (
                    <div className="absolute left-[208px] top-0 z-30 w-72 rounded-xl border border-white/10 bg-[#0f172a]/95 p-3.5 shadow-2xl backdrop-blur-md pointer-events-none animate-in fade-in slide-in-from-left-2 duration-150 text-white">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-primary mb-2 flex items-center gap-1">
                        <Sparkles className="h-3 w-3" /> Quick Summary
                      </div>
                      {realMeeting.summary.decisions.length > 0 && (
                        <div className="mb-2">
                          <div className="text-[9px] font-semibold text-white/50 uppercase">Key Decision</div>
                          <p className="text-[11px] text-white/80 leading-normal line-clamp-2 mt-0.5">• {realMeeting.summary.decisions[0]}</p>
                        </div>
                      )}
                      {realMeeting.summary.nextSteps.length > 0 && (
                        <div>
                          <div className="text-[9px] font-semibold text-white/50 uppercase">Next Step</div>
                          <p className="text-[11px] text-white/80 leading-normal line-clamp-2 mt-0.5">• {realMeeting.summary.nextSteps[0]}</p>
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
      
      {/* Add Past Meeting Modal Overlay */}
      {showAddMeetingModal && (
        <div className="absolute inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0f172a] p-5 shadow-soft-lg animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Add Past Meeting Node</h3>
              <Button variant="ghost" size="icon-sm" onClick={() => setShowAddMeetingModal(false)}><X className="h-4 w-4" /></Button>
            </div>
            
            {availableMeetings.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">No unlinked past meetings available.</p>
            ) : (
              <ScrollArea className="h-[280px] overflow-hidden border border-white/5 bg-black/20 p-2 rounded-xl">
                <div className="space-y-1.5 pr-2">
                  {availableMeetings.map(meeting => (
                    <button
                      key={meeting.id}
                      type="button"
                      onClick={() => handleAddMeetingNode(meeting.id, meeting.title)}
                      className="w-full text-left rounded-xl border border-white/5 bg-white/2 hover:bg-white/5 hover:border-white/10 px-3 py-2 flex flex-col gap-0.5 transition"
                    >
                      <div className="text-xs font-semibold text-white/90 truncate">{meeting.title}</div>
                      <div className="text-[10px] text-white/40">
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
