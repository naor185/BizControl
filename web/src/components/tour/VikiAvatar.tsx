import Viki, { type VikiPose } from "@/components/viki/Viki";

export default function VikiAvatar({ size = 36, className = "", pose = "idle" }: { size?: number; className?: string; pose?: VikiPose }) {
    return <Viki crop="head" size={size} pose={pose} still={size <= 20} className={className} />;
}
