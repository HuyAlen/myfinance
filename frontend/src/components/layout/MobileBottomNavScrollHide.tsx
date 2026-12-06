"use client";

import BottomNav from "./BottomNav";
import styles from "./MobileBottomNavScrollHide.module.css";

type Props = {
  onMoreMenuOpenChange: (open: boolean) => void;
  holdVisible: boolean;
};

/** P17: keep the existing integration boundary but retire scroll auto-hide.
 * A visible navigation control must never be disabled by a scroll effect.
 * Actual blocking dialogs keep their existing independent overlay behavior.
 */
export default function MobileBottomNavScrollHide({
  onMoreMenuOpenChange,
}: Props) {
  return (
    <div className={styles.scope} data-hidden="false">
      <BottomNav onMoreMenuOpenChange={onMoreMenuOpenChange} />
    </div>
  );
}
