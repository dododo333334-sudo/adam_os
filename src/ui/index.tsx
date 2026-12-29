import * as Dialog from "@radix-ui/react-dialog";
import { X, GripVertical } from "lucide-react";
import {
  DndContext,
  closestCenter,
  useSensors,
  useSensor,
  PointerSensor,
  KeyboardSensor,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import type { ReactNode } from "react";
export { Button } from "./button";
export function Sheet({
  title,
  returnFocus,
  close,
  children,
}: {
  title: string;
  returnFocus?: React.RefObject<HTMLButtonElement | null>;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            if (
              returnFocus?.current?.isConnected &&
              !document.querySelector('[role="dialog"]')
            ) {
              event.preventDefault();
              returnFocus.current.focus();
            }
          }}
          aria-describedby={undefined}
          className="sheet"
        >
          <div className="bar">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close aria-label="關閉">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function Item({ id, children }: { id: string; children: ReactNode }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      className="sort"
      style={{
        transform: transform
          ? "translate(" + transform.x + "px," + transform.y + "px)"
          : undefined,
        transition,
        zIndex: isDragging ? 2 : 0,
      }}
    >
      <button
        {...attributes}
        {...listeners}
        aria-label="拖曳排序"
        className="touch-none cursor-grab"
      >
        <GripVertical />
      </button>
      {children}
    </div>
  );
}
export function Sort<T extends { id: string }>({
  items,
  render,
  save,
}: {
  items: T[];
  render: (x: T) => ReactNode;
  save: (a: T[]) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && over.id !== active.id)
          save(
            arrayMove(
              items,
              items.findIndex((x) => x.id === active.id),
              items.findIndex((x) => x.id === over.id),
            ),
          );
      }}
    >
      <SortableContext items={items}>
        {items.map((x) => (
          <Item key={x.id} id={x.id}>
            {render(x)}
          </Item>
        ))}
      </SortableContext>
    </DndContext>
  );
}
